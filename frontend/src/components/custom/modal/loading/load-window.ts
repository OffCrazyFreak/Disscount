import type { ReactNode } from "react";

import WindowLoadFailed, {
  type IWindowLoadFailedProps,
} from "@/components/custom/modal/loading/window-load-failed";
import {
  isChunkLoadError,
  reloadAfterChunkLoadError,
} from "@/lib/pwa/chunk-load-recovery";

interface IWindowModule<TProps> {
  default: (props: TProps) => ReactNode;
}

/** Without this, a window whose code does not download takes the whole app down to the error page. */
export async function loadWindow<TProps>(
  load: () => Promise<IWindowModule<TProps>>,
): Promise<IWindowModule<TProps & IWindowLoadFailedProps>> {
  try {
    return await load();
  } catch (error) {
    // Never settles, so nothing flashes before the page is gone.
    if (reloadAfterChunkLoadError(error)) return new Promise(() => {});
    if (!isChunkLoadError(error)) throw error;

    return { default: WindowLoadFailed };
  }
}
