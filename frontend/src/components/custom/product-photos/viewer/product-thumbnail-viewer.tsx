"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { ModalShell } from "@/components/custom/modal/modal-shell";
import LazyProductPhotoViewer from "@/components/custom/product-photos/viewer/lazy-product-photo-viewer";
import { useUser } from "@/context/user-context";
import { useProductImages } from "@/lib/api/product-images/hooks";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { isAdmin } from "@/lib/api/schemas/user/auth-user";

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
    <LazyProductPhotoViewer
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
