import { isIP } from "node:net";

const IPV6_GROUPS = 8;
const SUBNET_GROUPS = 4;
const MAPPED_PREFIX = ["0", "0", "0", "0", "0", "ffff"];

/** Writes a dotted IPv4 tail as the two 16-bit groups it stands for. */
function hexGroupsOf(part: string): string[] {
  if (isIP(part) !== 4) return [part];

  const [a, b, c, d] = part.split(".").map(Number);

  return [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
}

function expandIpv6(address: string): string[] {
  const [head, tail] = address.split("::");
  const left = head ? head.split(":").flatMap(hexGroupsOf) : [];
  const right = tail ? tail.split(":").flatMap(hexGroupsOf) : [];
  const missing =
    tail === undefined ? 0 : IPV6_GROUPS - left.length - right.length;

  return [...left, ...Array<string>(missing).fill("0"), ...right].map((group) =>
    Number.parseInt(group, 16).toString(16),
  );
}

function ipv4Of(high: string, low: string): string {
  const value = (Number.parseInt(high, 16) << 16) | Number.parseInt(low, 16);

  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
}

/** One visitor owns a whole IPv6 /64, so it is one bucket, as better-auth and the contact form limit it. */
export function rateLimitAddress(ip: string): string {
  if (isIP(ip) !== 6) return ip;

  const groups = expandIpv6(ip.toLowerCase());
  // A mapped address is an IPv4 visitor in any spelling, so it shares that address's bucket.
  if (MAPPED_PREFIX.every((group, index) => groups[index] === group))
    return ipv4Of(groups[6], groups[7]);

  const prefix = groups
    .slice(0, SUBNET_GROUPS)
    .map((group) => group.padStart(4, "0"));

  return `${prefix.join(":")}::/64`;
}
