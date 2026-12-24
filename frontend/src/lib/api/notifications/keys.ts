// The `notifications` root is allowlisted for offline persistence in lib/offline/cache/cached-query-keys.ts.
export const NOTIFICATION_QUERY_KEYS = {
  all: ["notifications"] as const,
  bell: ["notifications", "bell"] as const,
};
