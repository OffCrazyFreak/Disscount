import { useFormatter, useTranslations } from "next-intl";

import ResponsiveLabel from "@/components/custom/common/display/responsive-label";

interface IOpeningTabsProps {
  chainCount: number;
}

/** Looks like SectionTabs, whose sliding bar takes longer to start than a tap may wait. */
export default function OpeningTabs({ chainCount }: IOpeningTabsProps) {
  const t = useTranslations("common.sectionNav");
  const format = useFormatter();

  return (
    <div className="relative flex h-12 text-[1.0625rem] before:absolute before:inset-x-0 before:bottom-0 before:h-0.75 before:rounded-full before:bg-border">
      <span className="relative flex flex-1 items-center justify-center gap-1.5 bg-linear-to-t from-primary/10 to-transparent to-75% font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-0.75 after:rounded-full after:bg-primary">
        <ResponsiveLabel full={t("stores")} short={t("storesShort")} />

        <span className="rounded-full bg-primary/10 px-1.5 text-xs leading-5 font-medium text-green-700 tabular-nums">
          {format.number(chainCount)}
        </span>
      </span>

      <span className="flex flex-1 items-center justify-center text-foreground/60">
        <ResponsiveLabel
          full={t("priceHistory")}
          short={t("priceHistoryShort")}
        />
      </span>
    </div>
  );
}
