import { Eye, Image as ImageIcon, ListPlus, Share2 } from "lucide-react";

import EyePen from "@/components/custom/icons/eye-pen";
import ListPen from "@/components/custom/icons/list-pen";
import { buttonVariants } from "@/components/ui/button";
import useSavedProductState from "@/features/products/hooks/use-saved-product-state";

interface IOpeningActionIconsProps {
  ean: string;
}

/** Looks like ProductActionButtons. */
export default function OpeningActionIcons({ ean }: IOpeningActionIconsProps) {
  const { isInWatchlist, isOnList } = useSavedProductState(ean);

  const icons = [
    isOnList ? ListPen : ListPlus,
    isInWatchlist ? EyePen : Eye,
    Share2,
    ImageIcon,
  ];

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {icons.map((Icon, index) => (
        <span
          key={index}
          className={buttonVariants({ size: "icon", className: "shrink-0" })}
        >
          <Icon />
        </span>
      ))}
    </div>
  );
}
