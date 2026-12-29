"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { ScanBarcode } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useCameraScanner } from "@/context/scanner-context";
import { IScannedCode } from "@/typings/scanned-code";
import ProductSearchBar from "@/components/custom/search/product/product-search-bar";
import ProductSearchBarStandIn from "@/components/custom/search/product/product-search-bar-stand-in";
import { productPath } from "@/utils/links/product-links";

export default function HeroActions() {
  const t = useTranslations("landing");
  const { openScanner } = useCameraScanner();
  const router = useRouter();

  function handleScan(code: IScannedCode) {
    const value = code.rawValue.trim();
    if (!value) return;

    router.push(productPath(value));
  }

  return (
    <>
      <Card className="bg-background max-w-xl mx-auto rounded-2xl shadow-xl p-8 space-y-4">
        <Suspense
          fallback={
            <ProductSearchBarStandIn
              placeholder={t("hero.searchPlaceholder")}
              allowScanning={false}
              submitButtonLocation="block"
            />
          }
        >
          <ProductSearchBar
            placeholder={t("hero.searchPlaceholder")}
            allowScanning={false}
            submitButtonLocation="block"
          />
        </Suspense>

        <div className="relative">
          <Separator />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="bg-background text-lg px-2 text-muted-foreground">
              {t("hero.or")}
            </span>
          </div>
        </div>

        <div>
          <Button
            onClick={(event) =>
              openScanner({ onScan: handleScan, opener: event.currentTarget })
            }
            variant="outline"
            effect="shine"
            size="lg"
            className="w-full text-lg"
          >
            <ScanBarcode aria-hidden="true" className="size-6 mr-2" />
            {t("hero.scanBarcode")}
          </Button>
        </div>
      </Card>
    </>
  );
}
