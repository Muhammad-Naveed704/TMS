import { NextResponse, type NextRequest } from "next/server";

/**
 * Tags every API request with its path, method and a request id, so the error log can say
 * exactly which call failed. The id is also returned in the x-request-id response header.
 */
export function proxy(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-fp-path", request.nextUrl.pathname);
  requestHeaders.set("x-fp-method", request.method);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
