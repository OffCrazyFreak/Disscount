"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useFormContext, useFormState, useWatch } from "react-hook-form";

import CardBalanceFields from "@/features/digital-cards/components/forms/fields/card-balance-fields";
import CardDateField from "@/features/digital-cards/components/forms/fields/card-date-field";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import type { DigitalCardRequest } from "@/lib/api/types";

export default function CardDetailsSection() {
  const t = useTranslations("digitalCards.form");
  const form = useFormContext<DigitalCardRequest>();
  const [cardType, validFrom, expiresOn, balance] = useWatch({
    control: form.control,
    name: ["cardType", "validFrom", "expiresOn", "balance"],
  });

  const { errors } = useFormState({
    control: form.control,
    name: ["validFrom", "expiresOn", "balance", "balanceUnit"],
  });

  // Starts open when the card already has details; the user's own toggle wins after that.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const isGift = cardType === "gift";
  // A gift card has its end date above, right under the type.
  const hasDetails = !!validFrom || (!isGift && !!expiresOn) || balance != null;
  // A collapsed field with an error would block Save with no visible reason.
  const hasError =
    !!errors.validFrom ||
    (!isGift && !!errors.expiresOn) ||
    (isGift && (!!errors.balance || !!errors.balanceUnit));
  const open = hasError || (toggled ?? hasDetails);

  return (
    <Collapsible open={open} onOpenChange={setToggled}>
      <CollapsibleTrigger className="flex w-full items-center justify-between rounded-md py-2 text-sm font-medium">
        {t("moreDetails")}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>

      <CollapsibleContent className="space-y-4 px-0.5">
        <div className="grid gap-4 sm:grid-cols-2">
          <CardDateField name="validFrom" />
          {!isGift && <CardDateField name="expiresOn" />}
        </div>

        {isGift && <CardBalanceFields />}
      </CollapsibleContent>
    </Collapsible>
  );
}
