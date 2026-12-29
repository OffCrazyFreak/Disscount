"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import EmptyPhotoTile from "@/features/products/components/product-photos/empty-photo-tile";
import PhotoBand from "@/components/custom/product-photos/photo-band";
import LazyProductPhotoViewer from "@/components/custom/product-photos/viewer/lazy-product-photo-viewer";
import PhotoTile from "@/components/custom/product-photos/photo-tile";
import LazyProductPhotoDialogs from "@/features/products/components/product-photos/lazy-product-photo-dialogs";
import ProductPhotoStrip from "@/features/products/components/product-photos/product-photo-strip";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useUser } from "@/context/user-context";
import useEverTrue from "@/hooks/state/use-ever-true";
import { useProductImages } from "@/lib/api/product-images/hooks";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { isAdmin } from "@/lib/api/schemas/user/auth-user";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { cn } from "@/lib/utils";

// The viewer and its plugins only load once someone opens a photo.
interface IProductPhotoGalleryProps {
  ean: string;
  productName: string;
  className?: string;
}

const TILE_FOCUS =
  "relative block size-full cursor-zoom-in rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";

export default function ProductPhotoGallery({
  ean,
  productName,
  className,
}: IProductPhotoGalleryProps) {
  const t = useTranslations("productPhotos");
  const { user } = useUser();
  const photos = useProductImages(ean);
  const { data, isLoading } = photos;
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [isManaging, setIsManaging] = useState(false);
  const areDialogsNeeded = useEverTrue(isAdding || isManaging);

  const admin = isAdmin(user?.accountType);
  const images = data?.images ?? [];
  const main = images[0];

  // Uploads need an account, so a signed-out visitor gets the shared sign-in modal first.
  function requestAdd() {
    setViewerIndex(null);
    if (user) setIsAdding(true);
    else openModalUrl({ name: "login" });
  }

  function requestManage() {
    setViewerIndex(null);
    setIsManaging(true);
  }

  return (
    // As tall as the rows the parent grid gives it; the main photo and strip squares follow that height.
    <section
      aria-label={t("manager.title")}
      className={cn("flex gap-2.5", className)}
    >
      <div className="aspect-square h-full shrink-0">
        {isLoading ? (
          <Skeleton className="size-full rounded-xl" />
        ) : main ? (
          <button
            type="button"
            aria-label={t("photo.open", { name: productName })}
            onClick={() => setViewerIndex(0)}
            className={TILE_FOCUS}
          >
            <PhotoTile
              src={main.smallUrl}
              alt={t("photo.alt", { name: productName })}
              loading="eager"
              className="size-full shadow-sm"
            >
              {main.status === "PENDING" && (
                <span className="absolute top-2 left-2 max-w-[calc(100%-2.5rem)] truncate rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                  {t("photo.unverified")}
                </span>
              )}
              {images.length > 1 && (
                // Wide screens show the other photos in the strip, so the count is for narrow ones.
                <Badge
                  size="count"
                  aria-hidden="true"
                  className="absolute top-2 right-2 md:hidden"
                >
                  +{images.length - 1}
                </Badge>
              )}
              <PhotoBand action="open" />
            </PhotoTile>
          </button>
        ) : hasLoadFailed(photos) ? (
          // The product may well have photos, so nobody is asked to add the first one.
          <button
            type="button"
            aria-label={t("photo.retry")}
            onClick={() => void photos.refetch()}
            className={cn(TILE_FOCUS, "cursor-pointer")}
          >
            <EmptyPhotoTile action="retry" />
          </button>
        ) : (
          <button
            type="button"
            aria-label={t("photo.add")}
            onClick={requestAdd}
            className={cn(TILE_FOCUS, "cursor-pointer")}
          >
            <EmptyPhotoTile action="add" />
          </button>
        )}
      </div>

      <ProductPhotoStrip
        images={images}
        onOpen={setViewerIndex}
        onAdd={requestAdd}
        className="hidden md:grid"
      />

      {areDialogsNeeded && (
        <LazyProductPhotoDialogs
          ean={ean}
          productName={productName}
          isAdmin={admin}
          isLoggedIn={Boolean(user)}
          isAdding={isAdding}
          onAddingChange={setIsAdding}
          isManaging={isManaging}
          onManagingChange={setIsManaging}
        />
      )}

      {viewerIndex !== null && main && (
        <LazyProductPhotoViewer
          ean={ean}
          productName={productName}
          images={images}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          onAdd={requestAdd}
          onManage={admin ? requestManage : undefined}
          canReport={Boolean(user)}
          isAdmin={admin}
        />
      )}
    </section>
  );
}
