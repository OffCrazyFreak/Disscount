"use client";

import { ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";

import UserAvatar from "@/components/custom/common/display/user-avatar";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import UserMenu from "@/components/custom/user-menu/user-menu";
import NotificationsPopover from "@/components/custom/notifications/notifications-popover";
import { useUser } from "@/context/user-context";

/** Mobile-only, because the header's menu trigger is not reachable from the sheet. */
export default function SidebarUser() {
  const t = useTranslations("shell");
  const { accountUser: user, hasUnverifiedAccount } = useUser();
  const { setOpenMobile } = useSidebar();

  // Without a profile the menu still has to be there, as the sidebar offers no login then.
  if (!user && !hasUnverifiedAccount) return null;

  const avatarUser = {
    name: user?.username || "",
    email: user?.email || "",
    image: user?.image || null,
  };

  return (
    <SidebarMenu className="md:hidden">
      <SidebarMenuItem className="flex items-center gap-1">
        <UserMenu
          side="top"
          trigger={
            <SidebarMenuButton
              size="lg"
              className="flex-1 cursor-pointer data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <UserAvatar
                className="border-2 border-primary text-sm font-bold"
                user={avatarUser}
                size="lg"
              />

              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-bold">
                  {user?.username ?? t("userMenu.trigger")}
                </span>
                <span className="truncate text-xs text-gray-400">
                  {user?.email}
                </span>
              </div>

              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          }
        />

        {/* The sheet closes by itself only on a new page, and a shop can open on the page already shown. */}
        <NotificationsPopover onSelect={() => setOpenMobile(false)} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
