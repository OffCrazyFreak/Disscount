import { useTranslations } from "next-intl";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERIODS } from "@/constants/price-history";

const PERIOD_LABELS = {
  "1M": "month",
  "3M": "threeMonths",
  "1Y": "year",
  ALL: "all",
} as const;

// Selection lives in the parent Radix Tabs context; each trigger carries its value.
export default function PriceHistoryPeriodSelect() {
  const t = useTranslations("products");

  return (
    <TabsList>
      {PERIODS.map((period) => (
        <TabsTrigger key={period} value={period}>
          {t(`historyPeriod.${PERIOD_LABELS[period]}`)}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
