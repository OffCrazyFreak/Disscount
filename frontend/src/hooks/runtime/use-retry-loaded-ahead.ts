import { useEffect, useEffectEvent, useState } from "react";

import { usePathname } from "@/i18n/navigation";
import { forgetLoadedAhead, wasLoadedAhead } from "@/lib/pages-loaded-ahead";

/** True while it asks again for a page that failed before the tap, because Next keeps the failed copy for minutes. */
export function useRetryLoadedAhead(error: unknown, retry: () => void) {
  const pathname = usePathname();
  // Tied to the error, so a second failure shows the error page instead of retrying for ever.
  const [retriedError] = useState(() =>
    wasLoadedAhead(pathname) ? { error } : null,
  );
  const isRetrying = retriedError !== null && retriedError.error === error;

  const retryOnce = useEffectEvent(() => {
    if (!wasLoadedAhead(pathname)) return;

    forgetLoadedAhead(pathname);
    retry();
  });

  useEffect(() => {
    if (isRetrying) retryOnce();
  }, [isRetrying]);

  return isRetrying;
}
