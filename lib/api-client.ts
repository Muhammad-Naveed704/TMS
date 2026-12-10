import { tr } from "@/lib/i18n";

export class ApiClientError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

const humanize = (key: string) => key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
/** Plain-language versions of the validator's default messages. */
const friendly = (message: string) => message
  .replace(/^Too small: expected string to have >=(\d+) characters?$/, (_, n: string) => tr("must be at least {count} characters", { count: n }))
  .replace(/^Too big: expected string to have <=(\d+) characters?$/, (_, n: string) => tr("must be at most {count} characters", { count: n }))
  .replace(/^Too small: expected number to be >=?(-?[\d.]+)$/, (_, n: string) => tr("must be at least {count}", { count: n }))
  .replace(/^Too big: expected number to be <=?(-?[\d.]+)$/, (_, n: string) => tr("must be at most {count}", { count: n }))
  .replace(/^Too small: expected array to have >=(\d+) items?$/, (_, n: string) => tr("needs at least {count} selection(s)", { count: n }))
  .replace(/^Invalid input: expected number, received NaN$/, () => tr("must be a number"))
  .replace(/^Invalid input: expected (\w+), received undefined$/, () => tr("is required"))
  .replace(/^Invalid email address$/, () => tr("is not a valid email address"))
  .replace(/^Invalid UUID$/, () => tr("must be selected from the list"))
  .replace(/^Invalid ISO (date|datetime)$/i, () => tr("must be a valid date"));

/** Turns `{ error, details: { fieldErrors, formErrors } }` into one readable sentence for toasts. */
function readableError(body: { error?: string; details?: { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] } }, status: number) {
  const fieldErrors = Object.entries(body.details?.fieldErrors ?? {}).filter(([, messages]) => messages?.length).map(([field, messages]) => { const text = friendly(messages![0]); return text === messages![0] ? `${humanize(field)}: ${text}` : `${humanize(field)} ${text}`; });
  const formErrors = body.details?.formErrors ?? [];
  const parts = [...fieldErrors, ...formErrors];
  if (parts.length) return parts.join(" · ");
  if (body.error) return body.error;
  return status >= 500 ? tr("Server error ({status}). Please try again.", { status }) : tr("Request failed ({status})", { status });
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    const headers = new Headers(init?.headers);
    if (!(typeof FormData !== "undefined" && init?.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new ApiClientError(tr("Cannot reach the server. Check your connection and try again."), 0);
  }
  let body: { data?: T; error?: string; details?: never } = {};
  try { body = await response.json(); } catch { /* non-JSON (e.g. a crash page) */ }
  if (!response.ok) throw new ApiClientError(readableError(body, response.status), response.status, body.details);
  return body.data as T;
}

export const api = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, data: unknown) => request<T>(url, { method: "POST", body: JSON.stringify(data) }),
  postForm: <T>(url: string, data: FormData) => request<T>(url, { method: "POST", body: data }),
  patch: <T>(url: string, data: unknown) => request<T>(url, { method: "PATCH", body: JSON.stringify(data) }),
  put: <T>(url: string, data: unknown) => request<T>(url, { method: "PUT", body: JSON.stringify(data) }),
  /** Sends a file as the raw request body (e.g. a photo). */
  putFile: <T>(url: string, file: Blob) => request<T>(url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } }),
  delete: <T = { success: true }>(url: string, data?: unknown) => request<T>(url, { method: "DELETE", ...(data === undefined ? {} : { body: JSON.stringify(data) }) }),
};

export type CRMResource = "clients" | "drivers" | "vehicles" | "invoices" | "maintenance";

export const crmApi = {
  list: <T>(resource: CRMResource, query = "") => api.get<T[]>(`/api/crm/${resource}${query ? `?${query}` : ""}`),
  create: <T>(resource: CRMResource, data: unknown) => api.post<T>(`/api/crm/${resource}`, data),
  update: <T>(resource: CRMResource, id: string, data: unknown) => api.patch<T>(`/api/crm/${resource}/${id}`, data),
  remove: (resource: CRMResource, id: string) => api.delete<ArchivedResult>(`/api/crm/${resource}/${id}`),
};

/** Deleted records go to the archive; restoring brings them back with everything deleted along with them. */
export const archiveApi = {
  restore: (archiveId: string) => api.post<{ success: true; entity_type: string; entity_id: string; label: string }>(`/api/archive/${encodeURIComponent(archiveId)}/restore`, {}),
  purge: (archiveId: string) => api.delete(`/api/archive/${encodeURIComponent(archiveId)}`),
};
export type ArchivedResult = { success: true; archive_id?: string };
