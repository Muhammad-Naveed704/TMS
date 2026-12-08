import "server-only";
import { HttpError } from "./api";

export function traccarConfigured() {
  return Boolean(process.env.TRACCAR_URL && process.env.TRACCAR_TOKEN && process.env.TRACCAR_DEVICE_HOST);
}

export function traccarDeviceHost() {
  const host = process.env.TRACCAR_DEVICE_HOST?.trim();
  if (!host) throw new HttpError("TRACCAR_DEVICE_HOST is not configured", 422);
  return host;
}

export async function traccarRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = process.env.TRACCAR_URL?.replace(/\/$/, "");
  const token = process.env.TRACCAR_TOKEN;
  if (!base || !token) throw new HttpError("Traccar server or token is not configured", 422);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${base}/api${path}`, {
      ...init, cache: "no-store", signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new HttpError(`Traccar request failed (${response.status}): ${detail || response.statusText}`, response.status === 404 ? 404 : 422);
    }
    return (response.status === 204 ? null : await response.json()) as T;
  } finally { clearTimeout(timeout); }
}

export type TraccarDevice = { id: number; name: string; uniqueId: string; status: string; positionId?: number };
export type TraccarPosition = { id: number; deviceId: number; latitude: number; longitude: number; speed: number; course: number; fixTime: string; valid: boolean; attributes: Record<string, unknown> };
