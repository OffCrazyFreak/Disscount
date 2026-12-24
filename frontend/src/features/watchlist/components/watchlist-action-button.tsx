import { X, Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import { cn } from "@/lib/utils";

interface IWatchlistActionButtonProps {
  action: "add" | "remove";
  isDisabled: boolean;
  isBusy?: boolean;
  onClick: () => void;
}

export default function WatchlistActionButton({
  action,
  isDisabled,
  isBusy = false,
  onClick,
}: IWatchlistActionButtonProps) {
  const t = useTranslations("watchlist");
  const isAdd = action === "add";
  const label = isAdd ? t("actionButton.watch") : t("actionButton.remove");
  const Icon = isAdd ? Eye : X;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          aria-label={label}
          className={cn(
            "shrink-0",
            isAdd
              ? "bg-primary hover:bg-primary/90"
              : "bg-red-600 hover:bg-red-700",
          )}
          onClick={onClick}
          disabled={isDisabled}
        >
          {isBusy ? (
            <BlockLoadingSpinner size={24} className="text-inherit" />
          ) : (
            <Icon />
          )}
        </Button>
      </TooltipTrigger>

      <TooltipContent
        variant={isAdd ? "primary" : "destructive"}
        className="px-2 py-1 text-xs"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
