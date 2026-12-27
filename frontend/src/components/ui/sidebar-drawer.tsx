"use client";

import {
  useRef,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

interface ISidebarDrawerProps extends Omit<
  ComponentProps<typeof DrawerContent>,
  "children"
> {
  side: "left" | "right";
  width: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestoreFocus: () => void;
  children?: ReactNode;
}

/** Its own file, so a page downloads the drawer library only once a phone needs it. */
export default function SidebarDrawer({
  side,
  width,
  open,
  onOpenChange,
  onRestoreFocus,
  children,
  ...props
}: ISidebarDrawerProps) {
  const t = useTranslations("ui");
  const drawerOpenerRef = useRef<Element | null>(null);

  return (
    <Drawer swipeDirection={side} open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        className="bg-sidebar text-sidebar-foreground max-w-8/10 p-0"
        initialFocus={() => {
          // Runs before focus moves in, so this is still what opened the drawer.
          drawerOpenerRef.current = document.activeElement;
          return true;
        }}
        finalFocus={() => {
          // A link or search can close the drawer on a page where what opened it is
          // gone or hidden (the map swaps the header's trigger for its own), and Safari
          // never focuses a tapped button; focus would drop to the page's top.
          const opener = drawerOpenerRef.current;

          if (
            opener instanceof HTMLElement &&
            opener !== document.body &&
            !opener.closest("[inert], [data-mobile]")
          ) {
            opener.focus({ preventScroll: true });
            if (document.activeElement === opener) return false;
          }

          onRestoreFocus();
          return false;
        }}
        style={{ "--sidebar-width": width, width } as CSSProperties}
        {...props}
      >
        <DrawerHeader className="sr-only">
          <DrawerTitle>{t("sidebar.mobileTitle")}</DrawerTitle>
          <DrawerDescription>
            {t("sidebar.mobileDescription")}
          </DrawerDescription>
        </DrawerHeader>
        <div className="flex h-full w-full flex-col">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
