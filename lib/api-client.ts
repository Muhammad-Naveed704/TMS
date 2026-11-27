export class ApiClientError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await response.json();
  if (!response.ok) throw new ApiClientError(body.error ?? "Request failed", response.status, body.details);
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
