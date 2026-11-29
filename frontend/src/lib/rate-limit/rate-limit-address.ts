import { isIP } from "node:net";

const IPV6_GROUPS = 8;
const SUBNET_GROUPS = 4;
const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

function expandIpv6(address: string): string[] {
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing =
    tail === undefined ? 0 : IPV6_GROUPS - left.length - right.length;

  return [...left, ...Array<string>(missing).fill("0"), ...right];
}

/** One visitor owns a whole IPv6 /64, so it is one bucket, as better-auth and the contact form limit it. */
export function rateLimitAddress(ip: string): string {
  const mapped = MAPPED_IPV4.exec(ip);
  if (mapped) return mapped[1];
  if (isIP(ip) !== 6) return ip;

  const prefix = expandIpv6(ip.toLowerCase())
    .slice(0, SUBNET_GROUPS)
    .map((group) => group.padStart(4, "0"));

  return `${prefix.join(":")}::/64`;
}
