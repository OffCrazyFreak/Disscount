import { useTranslations } from "next-intl";
import { ArrowRightLeft } from "lucide-react";

import { Banner } from "@/components/custom/common/feedback/banner";
import { Link } from "@/i18n/navigation";
import { productPath } from "@/utils/links/product-links";

interface IProductNewBarcodeNoteProps {
  canonicalEan: string;
}

/** A barcode a chain replaced: its page shows the product's merged prices, and this note names the code in use now. */
export default function ProductNewBarcodeNote({
  canonicalEan,
}: IProductNewBarcodeNoteProps) {
  const t = useTranslations("productDetail.newBarcode");

  return (
    <Banner variant="infoSoft" icon={ArrowRightLeft}>
      <p className="font-bold">{t("title")}</p>
      <p>
        {t("description", { code: canonicalEan })}{" "}
        <Link href={productPath(canonicalEan)} className="underline">
          {t("link")}
        </Link>
      </p>
    </Banner>
  );
}
