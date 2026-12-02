import "server-only";
import { headers } from "next/headers";

export { ipFromHeaders, validIp } from "../ip";
import { ipFromHeaders } from "../ip";

export type RequestInfo = { ip: string | null; userAgent: string | null; method: string | null; path: string | null; requestId: string | null };

/** Who / where / what for the request being handled (path, method and id are added by proxy.ts). */
export async function requestInfo(): Promise<RequestInfo> {
  try {
    const source = await headers();
    return {
      ip: ipFromHeaders(source),
      userAgent: source.get("user-agent")?.slice(0, 500) ?? null,
      method: source.get("x-fp-method"),
      path: source.get("x-fp-path"),
      requestId: source.get("x-request-id"),
    };
  } catch {
    // Called outside a request (scripts, build): nothing to report.
    return { ip: null, userAgent: null, method: null, path: null, requestId: null };
  }
}
