"use client";

import { type ReactNode } from "react";
import { SerwistProvider } from "@serwist/next/react";
import ReactQueryProviderWrapper from "@/app/providers/react-query-provider";
import SidebarProvider from "@/app/providers/sidebar-provider";
import ToasterProvider from "@/app/providers/toaster-provider";
import { UserProvider } from "@/context/user-context";
import { CameraScannerProvider } from "@/context/scanner-context";
import { NotificationsProvider } from "@/context/notifications/notifications-context";
import { ProductsSheetProvider } from "@/context/products-sheet-context";
import KeepOfflinePrices from "@/components/custom/pwa/offline-data/keep-offline-prices";
import PrefetchOfflineData from "@/components/custom/pwa/offline-data/prefetch-offline-data";
import RequestPersistentStorage from "@/components/custom/pwa/offline-data/request-persistent-storage";
import StorePagesForLocale from "@/components/custom/pwa/offline-data/store-pages-for-locale";
import ScanShortcut from "@/components/custom/pwa/scan-shortcut";
import AppUpdatePrompt from "@/components/custom/pwa/app-update-prompt";
import PushSync from "@/components/custom/push/push-sync";
import ComponentStackBoundary from "@/components/custom/common/shell/component-stack-boundary";

interface IProvidersProps {
  children: ReactNode;
}

export default function Providers({ children }: IProvidersProps) {
  return (
    // Outermost, so a provider or layout error reaching global-error.tsx carries its component stack.
    <ComponentStackBoundary>
      <SerwistProvider
        swUrl="/sw.js"
        // Dev would fight Turbopack's hot reload; no Cache Storage rejects registration uncatchably.
        disable={
          process.env.NODE_ENV === "development" ||
          typeof caches === "undefined"
        }
        cacheOnNavigation={false}
        // Serwist reloads on every `online` event unless told not to, which cut the sending of queued changes.
        reloadOnOnline={false}
        // Serwist defaults to a module worker, but sw.js is one bundled file and classic runs everywhere.
        options={{ type: "classic" }}
      >
        <ReactQueryProviderWrapper>
          <UserProvider>
            <NotificationsProvider>
              <SidebarProvider>
                <CameraScannerProvider>
                  <ProductsSheetProvider>
                    <ToasterProvider>
                      <RequestPersistentStorage />
                      <PrefetchOfflineData />
                      <KeepOfflinePrices />
                      <StorePagesForLocale />
                      <ScanShortcut />
                      <AppUpdatePrompt />
                      <PushSync />

                      {children}
                    </ToasterProvider>
                  </ProductsSheetProvider>
                </CameraScannerProvider>
              </SidebarProvider>
            </NotificationsProvider>
          </UserProvider>
        </ReactQueryProviderWrapper>
      </SerwistProvider>
    </ComponentStackBoundary>
  );
}
