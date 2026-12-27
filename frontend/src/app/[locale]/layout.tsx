import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "@/app/globals.css";

import AppSidebar from "@/components/custom/sidebar/app-sidebar";
import BottomNav from "@/components/custom/bottom-nav/bottom-nav";
import PriceDropStatus from "@/features/watchlist/components/price/price-drop-status";
import ProductsSheet from "@/features/products/components/products-sheet/lazy-products-sheet";
import Header from "@/components/custom/header/header";
import Footer from "@/components/custom/common/shell/footer";
import { EXPECTED_ACCOUNT_SCRIPT } from "@/lib/auth/account/expected-account";
import SkipLink, {
  MAIN_CONTENT_ID,
} from "@/components/custom/common/shell/skip-link";
import WindowScrollFade from "@/components/custom/common/scroll-fade/window-scroll-fade";
import BackToTopButton from "@/components/custom/fab/back-to-top-button";
import OAuthErrorToast from "@/components/custom/common/shell/oauth-error-toast";
import ModalRouter from "@/app/[locale]/components/modal-router/modal-router";
import InstallBanner from "@/components/custom/pwa/install-banner";
import PushAskCard from "@/components/custom/push/push-ask-card";
import Providers from "@/app/providers/providers";
import LocaleSync from "@/components/custom/locale/locale-sync";
import ZodLocale from "@/components/custom/locale/zod-locale";
import TouchKeyboardDismissal from "@/components/custom/common/shell/touch-keyboard-dismissal";
import LocaleSuggestion from "@/components/custom/locale/locale-suggestion";
import { ReactNode, Suspense } from "react";
import { isIndexableOrigin } from "@/utils/indexing";
import { NextIntlClientProvider } from "next-intl";
import { clientMessages } from "@/i18n/client-messages";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { LOCALES, OPEN_GRAPH_LOCALES } from "@/i18n/locales";
import { baselineEllipsis, huninn, sairaStencil } from "@/app/fonts";
import { appUrl, clientEnv } from "@/lib/env";
import { iosStartupImages } from "@/constants/pwa/ios-startup-images";
import { X_HANDLE } from "@/constants/site/social";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations("metadata");
  const indexable = isIndexableOrigin(clientEnv.NEXT_PUBLIC_APP_URL);

  return {
    metadataBase: new URL(appUrl()),
    title: {
      default: t("title"),
      template: "PingAI - %s",
    },
    description: t("description"),
    alternates: {
      canonical: "./",
    },
    openGraph: {
      type: "website",
      locale: OPEN_GRAPH_LOCALES[locale],
      siteName: "PingAI",
      title: t("title"),
      // Social previews truncate near 125 chars, so this is shorter than the meta one.
      description: t("socialDescription"),
    },
    twitter: {
      card: "summary_large_image",
      site: X_HANDLE,
      creator: X_HANDLE,
      title: t("title"),
      description: t("socialDescription"),
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "PingAI",
      startupImage: iosStartupImages,
    },
    icons: {
      icon: [
        { url: "/brand/icons/icon.svg", type: "image/svg+xml" },
        {
          url: "/brand/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
        },
        {
          url: "/brand/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
        },
      ],
      apple: [
        {
          url: "/brand/icons/apple-touch-icon-180.png",
          sizes: "180x180",
          type: "image/png",
        },
      ],
      other: [
        {
          rel: "mask-icon",
          url: "/brand/icons/mask-icon.svg",
          color: "#2ec50d",
        },
      ],
    },
    creator: "Jakov Jakovac",
    // Only the off switch, because Next adds its own noindex to error and 404 pages.
    ...(indexable ? {} : { robots: { index: false, follow: false } }),
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
  // Without this every env(safe-area-inset-*) resolves to 0, so the bottom nav would sit under the iOS home indicator.
  viewportFit: "cover",
  // Fixed bottom elements reposition instead of hiding behind the keyboard; iOS Safari ignores it.
  interactiveWidget: "resizes-content",
};

interface IRootLayoutProps {
  children: ReactNode;
}

export default async function RootLayout({
  children,
}: Readonly<IRootLayoutProps>) {
  const locale = await getLocale();
  const messages = clientMessages(await getMessages());

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className="scroll-pb-[var(--bottom-nav-total)] md:scroll-pb-0"
      // The script below adds an attribute before hydration.
      suppressHydrationWarning
    >
      <body
        className={`${sairaStencil.variable} ${baselineEllipsis.variable} ${huninn.variable} antialiased bg-zinc-50 relative`}
      >
        {/* A plain script, because next/script runs an inline one only after the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: EXPECTED_ACCOUNT_SCRIPT }} />

        <SkipLink />

        {/* Chrome fires beforeinstallprompt before hydration and never again, so a React listener can lose it. */}
        <Script id="install-prompt-capture" strategy="beforeInteractive">
          {`window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e;});`}
        </Script>

        {clientEnv.NEXT_PUBLIC_UMAMI_WEBSITE_ID && (
          <Script
            defer
            src="https://cloud.umami.is/script.js"
            data-website-id={clientEnv.NEXT_PUBLIC_UMAMI_WEBSITE_ID}
            strategy="afterInteractive"
          />
        )}

        <NextIntlClientProvider messages={messages}>
          <Providers>
            <LocaleSync />
            <ZodLocale />
            <TouchKeyboardDismissal />
            <InstallBanner />
            <PushAskCard />

            <Suspense fallback={null}>
              <OAuthErrorToast />
            </Suspense>

            <Suspense fallback={null}>
              <ModalRouter />
            </Suspense>

            {/* Here, not on <main>, because the footer after main is what the bar would cover. */}
            <div className="min-h-svh flex flex-col w-full pb-[calc(var(--bottom-nav-total)+0.5rem)] md:pb-0">
              <div className="absolute inset-0 z-[-15] bg-[url('/+_pattern.png')] bg-repeat opacity-100" />
              <div className="absolute inset-0 -z-10 [background:radial-gradient(100%_100%_at_50%_50%,transparent_0%,#ffffff_60%)]" />
              <div className="absolute inset-0 -z-10 size-full [background:linear-gradient(90deg,rgba(255,255,255,0.9)_0%,rgba(255,255,255,0.0)_30%,rgba(255,255,255,0.0)_70%,rgba(255,255,255,0.9)_100%)]" />

              <Header />

              <aside>
                <Suspense fallback={null}>
                  <AppSidebar />
                </Suspense>
              </aside>

              {/* Clip x only, because clipping both cut the last child's bottom border and shadow. */}
              <main
                id={MAIN_CONTENT_ID}
                tabIndex={-1}
                className="scroll-mt-24 outline-none max-w-4xl mx-auto px-4 pt-4 mt-24 w-full overflow-x-clip"
              >
                <Suspense fallback={null}>
                  <LocaleSuggestion />
                </Suspense>

                {children}
              </main>

              <Footer />

              <WindowScrollFade />

              {/* Only past 600px of scroll, so a short page never shows one and no page has to opt in. */}
              <BackToTopButton />

              <BottomNav />

              <PriceDropStatus />
            </div>

            <Suspense fallback={null}>
              <ProductsSheet />
            </Suspense>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
