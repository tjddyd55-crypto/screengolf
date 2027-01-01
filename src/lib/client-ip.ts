/** 프록시가 뒤에 붙인 주소를 쓴다. 앞쪽 값은 클라이언트가 넣을 수 있다. */
export function clientIpFromForwarded(forwardedFor: string | null | undefined, realIp?: string | null): string {
  const hops = (forwardedFor ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const fromProxy = hops.at(-1);
  if (fromProxy) return fromProxy.slice(0, 64);
  const real = realIp?.trim();
  if (real) return real.slice(0, 64);
  return "unknown";
}
