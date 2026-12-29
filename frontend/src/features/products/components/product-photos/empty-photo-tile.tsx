import { Package } from "lucide-react";

import PhotoBand, {
  type PhotoAction,
} from "@/components/custom/product-photos/photo-band";

interface IEmptyPhotoTileProps {
  action: Exclude<PhotoAction, "open">;
}

export default function EmptyPhotoTile({ action }: IEmptyPhotoTileProps) {
  return (
    <div className="relative flex size-full items-center justify-center overflow-hidden rounded-xl bg-muted">
      <Package
        aria-hidden="true"
        className="size-1/3 text-muted-foreground/60"
      />
      <PhotoBand action={action} />
    </div>
  );
}
