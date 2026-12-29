import { useMediaQuery } from "@/hooks/viewport/use-media-query";

// Tailwind's md breakpoint as Tailwind writes it, so a larger browser font moves the script and the CSS together.
export function useIsMobile(): boolean {
  return useMediaQuery("(width < 48rem)");
}
