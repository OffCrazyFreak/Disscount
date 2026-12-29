import { useMediaQuery } from "@/hooks/viewport/use-media-query";

// True on devices with a real cursor (mouse/trackpad); false on touch and SSR.
export function useFinePointer(): boolean {
  return useMediaQuery("(hover: hover) and (pointer: fine)");
}
