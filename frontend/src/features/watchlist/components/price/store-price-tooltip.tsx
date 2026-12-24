"use client";

import type { ReactElement } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import StorePriceList from "@/components/custom/price/store-price-list";
import type { PriceDropDto } from "@/lib/api/types";

interface IStorePriceTooltipProps {
  offer: PriceDropDto;
  children: ReactElement;
}

export default function StorePriceTooltip({
  offer,
  children,
}: IStorePriceTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>

      <TooltipContent variant="neutral" className="px-3 py-2">
        <StorePriceList offer={offer} />
      </TooltipContent>
    </Tooltip>
  );
}
