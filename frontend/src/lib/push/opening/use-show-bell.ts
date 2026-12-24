import { usePathname, useRouter } from "@/i18n/navigation";

/** Opens the header's bell; the map hides the header on a phone, and the bell with it, so the map is left first. */
export function useShowBell(open: () => void) {
  const router = useRouter();
  const isMap = usePathname() === "/map";

  return function showBell() {
    if (isMap) router.push("/");
    open();
  };
}
