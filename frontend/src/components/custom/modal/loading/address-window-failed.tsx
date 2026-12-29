"use client";

import { useEffect, useState } from "react";

import WindowLoadFailed, {
  type IWindowLoadFailedProps,
} from "@/components/custom/modal/loading/window-load-failed";
import { reloadForNewBuild } from "@/lib/pwa/chunk-load-recovery";

/** Reloads once by itself, but only while the window is open: after it closes, a reload could lose other work. */
export default function AddressWindowFailed(props: IWindowLoadFailedProps) {
  const { open } = props;
  const [canReload, setCanReload] = useState(true);

  useEffect(() => {
    if (!open || !canReload) return;

    // The cooldown lives in sessionStorage, so the answer is a result of this effect, not of render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!reloadForNewBuild()) setCanReload(false);
  }, [open, canReload]);

  // Nothing flashes before the page is gone.
  if (canReload) return null;

  return <WindowLoadFailed {...props} />;
}
