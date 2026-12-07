import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  SHOPPING_LISTS_PAGE_PATH,
  WALLET_PAGE_PATH,
  WATCHLIST_PAGE_PATH,
} from "@/lib/pwa/precached-pages";
import OfflineRetryButton from "@/app/[locale]/offline/components/offline-retry-button";
import ReloadWhenBackOnline from "@/app/[locale]/offline/components/reload-when-back-online";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");

  return {
    title: t("offline.meta.title"),
    description: t("offline.meta.description"),
    // A fallback the service worker serves for any URL, so it has no address of its own.
    alternates: null,
    robots: { index: false, follow: false },
  };
}

// The pages the service worker stores with the app, so each one opens offline.
const STORED_PAGE_LINKS = [
  { href: SHOPPING_LISTS_PAGE_PATH, labelKey: "offline.links.shoppingLists" },
  { href: WALLET_PAGE_PATH, labelKey: "offline.links.digitalCards" },
  { href: WATCHLIST_PAGE_PATH, labelKey: "offline.links.watchlist" },
] as const;

export default function OfflinePage() {
  const t = useTranslations("common");

  return (
    <div className="m-2 flex items-center justify-center min-h-[70dvh]">
      <Card className="w-full max-w-md mx-auto">
        <CardHeader className="text-center space-y-4 text-muted-foreground">
          <CardTitle>
            <div className="text-2xl">{t("offline.title")}</div>
          </CardTitle>

          <CardDescription>{t("offline.storedPagesIntro")}</CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col items-center gap-2">
          {STORED_PAGE_LINKS.map(({ href, labelKey }) => (
            <Button key={href} asChild variant="outline" className="w-full">
              <Link href={href}>{t(labelKey)}</Link>
            </Button>
          ))}

          <OfflineRetryButton className="mt-4" />
          <ReloadWhenBackOnline />
        </CardContent>
      </Card>
    </div>
  );
}
