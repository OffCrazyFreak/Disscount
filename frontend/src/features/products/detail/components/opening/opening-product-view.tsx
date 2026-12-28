import LocaleSuggestion from "@/components/custom/locale/locale-suggestion";
import PageBackground from "@/components/custom/common/shell/page-background";
import OpeningBreadcrumbs from "@/features/products/detail/components/opening/opening-breadcrumbs";
import OpeningInfo from "@/features/products/detail/components/opening/opening-info";
import OpeningSections from "@/features/products/detail/components/opening/opening-sections";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IOpeningProductViewProps {
  product: ProductResponse;
}

export default function OpeningProductView({
  product,
}: IOpeningProductViewProps) {
  return (
    <div
      aria-hidden="true"
      data-opening-product
      className="fixed inset-0 z-[var(--z-opening-product)] touch-none overflow-hidden bg-zinc-50"
    >
      {/* As tall as a product page usually is, so the paper fades out in the same place. */}
      <PageBackground className="bottom-auto z-0 h-[300svh]" />

      <div inert className="relative mx-auto mt-24 w-full max-w-4xl px-4 pt-4">
        <LocaleSuggestion />

        <div className="space-y-4">
          <OpeningBreadcrumbs product={product} />

          <div className="space-y-4">
            <section>
              <OpeningInfo product={product} />
            </section>

            <OpeningSections product={product} />
          </div>
        </div>
      </div>
    </div>
  );
}
