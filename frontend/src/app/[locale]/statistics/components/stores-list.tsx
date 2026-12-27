"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp } from "lucide-react";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import cijeneService from "@/lib/cijene-api";
import StoreItem from "@/app/[locale]/statistics/components/store-item";
import { compareHr } from "@/utils/format/strings";

export default function ChainList() {
  const t = useTranslations("statistics");
  const [expandedChain, setExpandedChain] = useState<string | null>(null);

  const query = cijeneService.useGetChainStats();
  const { data: chainStats, isLoading: statsLoading } = query;

  function toggleChainExpansion(chainCode: string) {
    setExpandedChain((prev) => (prev === chainCode ? null : chainCode));
  }

  const sortedStats = [...(chainStats?.chain_stats ?? [])].sort((a, b) =>
    compareHr(a.chain_code, b.chain_code),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="size-5" />
          {t("chains.title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {statsLoading ? (
          <div className="flex items-center gap-2">
            <BlockLoadingSpinner size={16} />
            {t("chains.loading")}
          </div>
        ) : hasLoadFailed(query) ? (
          <LoadFailed onRetry={() => void query.refetch()} />
        ) : chainStats ? (
          <div>
            {sortedStats.map((stat, index) => (
              <StoreItem
                key={stat.chain_code}
                stat={stat}
                isExpanded={expandedChain === stat.chain_code}
                onToggle={() => toggleChainExpansion(stat.chain_code)}
                isLast={index === sortedStats.length - 1}
              />
            ))}
          </div>
        ) : (
          <div className="text-gray-500">{t("chains.empty")}</div>
        )}
      </CardContent>
    </Card>
  );
}
