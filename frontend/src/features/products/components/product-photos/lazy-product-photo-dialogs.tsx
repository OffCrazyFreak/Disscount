"use client";

import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import type { IProductPhotoDialogsProps } from "@/features/products/components/product-photos/product-photo-dialogs";

const LazyDialogs = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/features/products/components/product-photos/product-photo-dialogs"),
      { isInAddress: false },
    ),
  { ssr: false },
);

export default function LazyProductPhotoDialogs(
  props: IProductPhotoDialogsProps,
) {
  function handleOpenChange(isOpen: boolean) {
    if (isOpen) return;

    props.onAddingChange(false);
    props.onManagingChange(false);
  }

  return (
    <LazyDialogs
      {...props}
      open={props.isAdding || props.isManaging}
      onOpenChange={handleOpenChange}
    />
  );
}
