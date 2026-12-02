// Pure helpers (no Next / database imports) so they can be unit-tested directly.

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6 = /^[0-9a-f:]+(?:%\w+)?$/i;

/** A real IPv4/IPv6 address or null (anything else would fail the Postgres inet column). */
export function validIp(value: string | null | undefined): string | null {
  let ip = value?.trim() ?? "";
  if (ip.startsWith("::ffff:") && IPV4.test(ip.slice(7))) ip = ip.slice(7); // IPv4 written as IPv6
  if (IPV4.test(ip)) return ip;
  return ip.includes(":") && IPV6.test(ip) ? ip.replace(/%\w+$/, "") : null;
}

/** Best-effort caller IP: the first address in x-forwarded-for (set by Vercel and most proxies), else x-real-ip. */
export function ipFromHeaders(source: Pick<Headers, "get">): string | null {
  return validIp(source.get("x-forwarded-for")?.split(",")[0]) ?? validIp(source.get("x-real-ip"));
}
