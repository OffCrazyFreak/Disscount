"use client";

import type { ComponentProps } from "react";
import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import type ProductPhotoViewer from "@/components/custom/product-photos/viewer/product-photo-viewer";

const LazyViewer = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/components/custom/product-photos/viewer/product-photo-viewer"),
    ),
  { ssr: false },
);

type ILazyProductPhotoViewerProps = ComponentProps<typeof ProductPhotoViewer>;

export default function LazyProductPhotoViewer(
  props: ILazyProductPhotoViewerProps,
) {
  return (
    <LazyViewer
      {...props}
      open
      onOpenChange={(isOpen) => !isOpen && props.onClose()}
    />
  );
}
