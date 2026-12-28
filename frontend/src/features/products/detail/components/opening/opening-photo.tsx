import PhotoBand from "@/components/custom/product-photos/photo-band";
import PhotoTile from "@/components/custom/product-photos/photo-tile";
import { Skeleton } from "@/components/ui/skeleton";
import { useProductThumbnail } from "@/lib/api/product-images/hooks";
import { cn } from "@/lib/utils";

interface IOpeningPhotoProps {
  ean: string;
  className: string;
}

/** The photo the list already loaded, in the place of the product's gallery. */
export default function OpeningPhoto({ ean, className }: IOpeningPhotoProps) {
  const { data: url } = useProductThumbnail(ean);

  return (
    <div className={cn("flex", className)}>
      <div className="aspect-square h-full shrink-0">
        {url ? (
          <PhotoTile src={url} alt="" className="size-full shadow-sm">
            <PhotoBand action="open" />
          </PhotoTile>
        ) : (
          <Skeleton className="size-full rounded-xl" />
        )}
      </div>
    </div>
  );
}
