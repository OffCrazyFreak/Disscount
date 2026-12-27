"use client";

import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import type { IProductPhotoViewerProps } from "@/components/custom/product-photos/viewer/product-photo-viewer";

const LazyViewer = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/components/custom/product-photos/viewer/product-photo-viewer"),
      { isInAddress: false },
    ),
  { ssr: false },
);

export default function LazyProductPhotoViewer(
  props: IProductPhotoViewerProps,
) {
  return (
    <LazyViewer
      {...props}
      open
      onOpenChange={(isOpen) => !isOpen && props.onClose()}
    />
  );
}
