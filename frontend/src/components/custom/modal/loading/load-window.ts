import type { ReactNode } from "react";

import AddressWindowFailed from "@/components/custom/modal/loading/address-window-failed";
import WindowLoadFailed, {
  type IWindowLoadFailedProps,
} from "@/components/custom/modal/loading/window-load-failed";
import { isChunkLoadError } from "@/lib/pwa/chunk-load-recovery";

interface IWindowModule<TProps> {
  default: (props: TProps) => ReactNode;
}

interface ILoadWindowOptions {
  /** Only a window in the address opens again after a reload; any other would just vanish. */
  isInAddress?: boolean;
}

/** Without this, a window whose code does not download takes the whole app down to the error page. */
export async function loadWindow<TProps>(
  load: () => Promise<IWindowModule<TProps>>,
  { isInAddress = true }: ILoadWindowOptions = {},
): Promise<IWindowModule<TProps & IWindowLoadFailedProps>> {
  try {
    return await load();
  } catch (error) {
    if (!isChunkLoadError(error)) throw error;

    return { default: isInAddress ? AddressWindowFailed : WindowLoadFailed };
  }
}
