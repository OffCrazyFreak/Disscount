"use client";

import { usePathname } from "@/i18n/navigation";
import { Suspense, useState } from "react";
import { SidebarMenuItem, SidebarMenuSub } from "@/components/ui/sidebar";
import SidebarProductNavShell from "@/components/custom/sidebar/sidebar-product-nav-shell";
import SidebarNavItem from "@/components/custom/sidebar/sidebar-nav-item";
import SidebarFilterMenu from "@/components/custom/sidebar/sidebar-filter-menu";
import SidebarFilterMenuSkeleton from "@/components/custom/sidebar/sidebar-filter-menu-skeleton";
import { useSidebarFilterOptions } from "@/hooks/state/use-sidebar-filter-options";
import {
  productNavItems,
  PLACEHOLDER_HREF,
  type INavigationItem,
  isNavItemLocked,
} from "@/constants/navigation";
import { useUser } from "@/context/user-context";
import { readListParam } from "@/utils/format/generic";
import { useClientSearchParams } from "@/hooks/state/use-client-search-params";

type OpenSection = "stores" | "locations" | null;

export default function SidebarProductNav() {
  const [openMenu, setOpenMenu] = useState<OpenSection>(null);
  const pathname = usePathname();
  const searchParams = useClientSearchParams();
  const { user } = useUser();
  const { chains, cities, haveChainsFailed, haveCitiesFailed } =
    useSidebarFilterOptions();

  const isOnProducts = pathname.startsWith("/products");

  const searchParamsString = searchParams?.toString() ?? "";
  const fullPath = `${pathname}${searchParamsString ? `?${searchParamsString}` : ""}`;

  function isItemActive(item: INavigationItem): boolean {
    if (item.id === "discounted") {
      return isOnProducts && searchParams?.get("discounted") === "true";
    }

    return item.href !== PLACEHOLDER_HREF && fullPath.startsWith(item.href);
  }

  function renderFilterMenu(child: INavigationItem) {
    const isStores = child.id === "stores";

    return (
      <SidebarFilterMenu
        key={child.id}
        item={child}
        filterKey={isStores ? "chain" : "location"}
        options={isStores ? chains : cities}
        hasFailed={isStores ? haveChainsFailed : haveCitiesFailed}
        selected={
          isOnProducts && searchParams
            ? readListParam(searchParams, isStores ? "chain" : "location", {
                legacyCsv: true,
              })
            : []
        }
        isOpen={openMenu === child.id}
        onOpenChange={(open) =>
          setOpenMenu(open ? (child.id as OpenSection) : null)
        }
      />
    );
  }

  return (
    <SidebarProductNavShell>
      {productNavItems.map((item) => (
        <SidebarMenuItem key={item.id}>
          <SidebarNavItem
            item={item}
            isActive={isItemActive(item)}
            isLocked={isNavItemLocked(item, user?.accountType)}
          />

          {item.children?.length ? (
            <Suspense
              fallback={
                <SidebarFilterMenuSkeleton count={item.children.length} />
              }
            >
              <SidebarMenuSub className="gap-0">
                {item.children.map(renderFilterMenu)}
              </SidebarMenuSub>
            </Suspense>
          ) : null}
        </SidebarMenuItem>
      ))}
    </SidebarProductNavShell>
  );
}
