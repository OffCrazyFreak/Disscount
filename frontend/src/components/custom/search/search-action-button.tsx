"use client";

import { ChevronsUp, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useScrolledPast } from "@/hooks/viewport/use-scrolled-past";
import { BACK_TO_TOP_THRESHOLD_PX, scrollToTop } from "@/utils/ui/scroll";

/** Full width and stacked, rather than sharing a row with the field */
const BASE_CLASS = "grow px-6 text-lg hover:bg-secondary";

interface ISearchActionButtonProps {
  label: string;
  block?: boolean;
  disabled?: boolean;
  /** True when submitting this query would leave the page exactly as it is */
  isUnchanged: boolean;
  /** Only looks disabled, because a really disabled one also stops Enter before scripts run */
  isAlwaysPressable?: boolean;
  /** An owning `form` attribute makes it the default button, so Enter works wherever it sits. */
  form?: string;
}

/** Returns to the top when idle and scrolled, because a disabled Pretraži wastes a whole button. */
export default function SearchActionButton({
  label,
  block = false,
  disabled = false,
  isUnchanged,
  isAlwaysPressable = false,
  form,
}: ISearchActionButtonProps) {
  const t = useTranslations("shell");
  const canReturn = useScrolledPast(BACK_TO_TOP_THRESHOLD_PX);

  if (!disabled && isUnchanged && canReturn) {
    return (
      <Button
        type="button"
        size="lg"
        effect="shineHover"
        onClick={scrollToTop}
        className={cn(BASE_CLASS, block && "w-full")}
      >
        <ChevronsUp className="size-5" />
        {t("search.backToTop")}
      </Button>
    );
  }

  return (
    <Button
      type="submit"
      form={form}
      size="lg"
      effect="shineHover"
      disabled={disabled || (isUnchanged && !isAlwaysPressable)}
      className={cn(
        BASE_CLASS,
        block && "w-full",
        isAlwaysPressable && "opacity-50 shadow-none",
      )}
    >
      <Search className="size-5" />
      {label}
    </Button>
  );
}
