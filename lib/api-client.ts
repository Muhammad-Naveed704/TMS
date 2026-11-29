export class ApiClientError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

const humanize = (key: string) => key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
/** Plain-language versions of the validator's default messages. */
const friendly = (message: string) => message
  .replace(/^Too small: expected string to have >=(\d+) characters?$/, "must be at least $1 characters")
  .replace(/^Too big: expected string to have <=(\d+) characters?$/, "must be at most $1 characters")
  .replace(/^Too small: expected number to be >=?(-?[\d.]+)$/, "must be at least $1")
  .replace(/^Too big: expected number to be <=?(-?[\d.]+)$/, "must be at most $1")
  .replace(/^Too small: expected array to have >=(\d+) items?$/, "needs at least $1 selection(s)")
  .replace(/^Invalid input: expected number, received NaN$/, "must be a number")
  .replace(/^Invalid input: expected (\w+), received undefined$/, "is required")
  .replace(/^Invalid email address$/, "is not a valid email address")
  .replace(/^Invalid UUID$/, "must be selected from the list")
  .replace(/^Invalid ISO (date|datetime)$/i, "must be a valid date");

/** Turns `{ error, details: { fieldErrors, formErrors } }` into one readable sentence for toasts. */
function readableError(body: { error?: string; details?: { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] } }, status: number) {
  const fieldErrors = Object.entries(body.details?.fieldErrors ?? {}).filter(([, messages]) => messages?.length).map(([field, messages]) => { const text = friendly(messages![0]); return text === messages![0] ? `${humanize(field)}: ${text}` : `${humanize(field)} ${text}`; });
  const formErrors = body.details?.formErrors ?? [];
  const parts = [...fieldErrors, ...formErrors];
  if (parts.length) return parts.join(" · ");
  if (body.error) return body.error;
  return status >= 500 ? `Server error (${status}). Please try again.` : `Request failed (${status})`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiClientError("Cannot reach the server. Check your connection and try again.", 0);
  }
  let body: { data?: T; error?: string; details?: never } = {};
  try { body = await response.json(); } catch { /* non-JSON (e.g. a crash page) */ }
  if (!response.ok) throw new ApiClientError(readableError(body, response.status), response.status, body.details);
  return body.data as T;
}

export const api = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, data: unknown) => request<T>(url, { method: "POST", body: JSON.stringify(data) }),
  patch: <T>(url: string, data: unknown) => request<T>(url, { method: "PATCH", body: JSON.stringify(data) }),
  delete: (url: string) => request<{ success: true }>(url, { method: "DELETE" }),
};

export type CRMResource = "clients" | "drivers" | "vehicles" | "invoices" | "maintenance";

export const crmApi = {
  list: <T>(resource: CRMResource, query = "") => api.get<T[]>(`/api/crm/${resource}${query ? `?${query}` : ""}`),
  create: <T>(resource: CRMResource, data: unknown) => api.post<T>(`/api/crm/${resource}`, data),
  update: <T>(resource: CRMResource, id: string, data: unknown) => api.patch<T>(`/api/crm/${resource}/${id}`, data),
  remove: (resource: CRMResource, id: string) => api.delete(`/api/crm/${resource}/${id}`),
};
