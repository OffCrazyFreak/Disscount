"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { ModalShell } from "@/components/custom/modal/modal-shell";
import { useUser } from "@/context/user-context";
import { useProductImages } from "@/lib/api/product-images/hooks";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { isAdmin } from "@/lib/api/schemas/user/auth-user";

const ProductPhotoViewer = dynamic(
  () =>
    import("@/components/custom/product-photos/viewer/product-photo-viewer"),
  { ssr: false },
);

interface IProductThumbnailViewerProps {
  ean: string;
  productName: string;
  onClose: () => void;
}

export default function ProductThumbnailViewer({
  ean,
  productName,
  onClose,
}: IProductThumbnailViewerProps) {
  const { user } = useUser();
  const [index, setIndex] = useState(0);
  const t = useTranslations("productPhotos");
  const photos = useProductImages(ean);
  const images = photos.data?.images ?? [];

  if (hasLoadFailed(photos)) {
    return (
      <ModalShell
        open
        onOpenChange={(open) => !open && onClose()}
        title={t("manager.title")}
      >
        <LoadFailed />
      </ModalShell>
    );
  }

  if (images.length === 0) return null;

  return (
    <ProductPhotoViewer
      ean={ean}
      productName={productName}
      images={images}
      index={index}
      onIndexChange={setIndex}
      onClose={onClose}
      canReport={Boolean(user)}
      isAdmin={isAdmin(user?.accountType)}
    />
  );
}
