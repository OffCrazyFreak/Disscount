"use client";

import { useFormContext, useWatch } from "react-hook-form";
import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { Skeleton } from "@/components/ui/skeleton";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import cijeneService from "@/lib/cijene-api";
import { getChainLabel } from "@/utils/format/labels";
import { cn } from "@/lib/utils";
import { SettingsFormValues } from "@/components/custom/settings/settings-schema";
import { compareHr } from "@/utils/format/strings";

export default function PinnedStoresGrid() {
  const t = useTranslations("settings");
  const form = useFormContext<SettingsFormValues>();
  const chainsQuery = cijeneService.useGetChainStats();
  const { data: chainStats, isLoading } = chainsQuery;

  const selected = useWatch({ control: form.control, name: "pinnedStores" });

  function toggleStore(chainCode: string) {
    const updated = selected.includes(chainCode)
      ? selected.filter((code) => code !== chainCode)
      : [...selected, chainCode];
    form.setValue("pinnedStores", updated, { shouldDirty: true });
  }

  if (hasLoadFailed(chainsQuery)) {
    return (
      <LoadFailedLine
        message={t("preferences.stores.loadFailed")}
        onRetry={() => void chainsQuery.refetch()}
      />
    );
  }

  return (
    <>
      {isLoading ? (
        <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="size-14 rounded-lg sm:size-16" />
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
          {chainStats?.chain_stats
            .slice()
            .sort((a, b) => compareHr(a.chain_code, b.chain_code))
            .map((chain) => {
              const isSelected = selected.includes(chain.chain_code);
              return (
                <button
                  type="button"
                  key={chain.chain_code}
                  aria-pressed={isSelected}
                  aria-label={getChainLabel(chain.chain_code)}
                  className={cn(
                    "relative shadow-sm border-2 rounded-lg cursor-pointer transition-all overflow-hidden bg-transparent p-0",
                    isSelected
                      ? "border-primary bg-green-100"
                      : "border-gray-200 hover:border-gray-400",
                  )}
                  onClick={() => toggleStore(chain.chain_code)}
                >
                  <div className="size-14 sm:size-20 grid place-items-center relative transition-all">
                    <StoreChainLogo
                      chain={chain.chain_code}
                      fill
                      sizes="96px"
                      className={cn(
                        "opacity-40 object-contain",
                        isSelected && "opacity-100",
                      )}
                    />
                  </div>
                  {isSelected && (
                    <div className="absolute top-1 right-1 size-4 bg-secondary rounded-full flex items-center justify-center">
                      <span
                        aria-hidden="true"
                        className="text-white text-[10px]"
                      >
                        {t("preferences.selectedMark")}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
        </div>
      )}
    </>
  );
}
