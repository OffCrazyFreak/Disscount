// The `notifications` root is allowlisted for offline persistence in lib/offline/cache/cached-query-keys.ts.
export const NOTIFICATION_QUERY_KEYS = {
  all: ["notifications"] as const,
  // The version changes with the shape, so a copy saved by an older app is never read.
  bell: ["notifications", "bell", "v2"] as const,
};
