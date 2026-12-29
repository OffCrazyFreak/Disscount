import { Suspense } from "react";
import { useTranslations } from "next-intl";
import ProductSearchBar from "@/components/custom/search/product/product-search-bar";
import ProductSearchBarStandIn from "@/components/custom/search/product/product-search-bar-stand-in";

export default function HeaderSearch() {
  const t = useTranslations("shell");

  return (
    <div className="max-w-72 hidden lg:block flex-1 ml-auto">
      <Suspense
        fallback={
          <ProductSearchBarStandIn
            placeholder={t("search.productsPlaceholder")}
            submitButtonLocation="none"
            allowScanning={true}
          />
        }
      >
        <ProductSearchBar
          placeholder={t("search.productsPlaceholder")}
          submitButtonLocation="none"
          allowScanning={true}
        />
      </Suspense>
    </div>
  );
}
