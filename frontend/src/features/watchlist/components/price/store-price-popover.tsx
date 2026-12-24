"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import PriceInfoButton from "@/components/custom/price/price-info-button";
import StorePriceList from "@/components/custom/price/store-price-list";
import type { PriceDropDto } from "@/lib/api/types";

interface IStorePricePopoverProps {
  offer: PriceDropDto;
  label: string;
}

export default function StorePricePopover({
  offer,
  label,
}: IStorePricePopoverProps) {
  return (
    <span className="relative z-20 inline-flex text-green-700">
      <Popover>
        <PopoverTrigger asChild>
          <PriceInfoButton
            label={label}
            title={label}
            className="text-inherit hover:text-inherit focus-visible:text-inherit"
          />
        </PopoverTrigger>

        <PopoverContent align="end" className="w-auto max-w-72 px-3 py-2">
          <StorePriceList offer={offer} />
        </PopoverContent>
      </Popover>
    </span>
  );
}
