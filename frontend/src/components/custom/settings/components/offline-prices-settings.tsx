"use client";

import { useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import SettingRow from "@/components/custom/settings/ui/setting-row";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { cn } from "@/lib/utils";
import { deleteOfflinePrices } from "@/lib/offline/prices/files/refresh-offline-prices";
import { NEARBY_PRICES_KEY } from "@/lib/cijene-api/nearby/use-nearby";
import { DEFAULT_RADIUS_KM } from "@/lib/offline/prices/files/wanted-squares";
import { keepPricesNear } from "@/lib/offline/prices/keep-prices-near";
import {
  heldPricesQueryOptions,
  useHeldPrices,
} from "@/lib/offline/prices/use-held-prices";
import { useKeptPlaces } from "@/lib/offline/prices/use-kept-places";
import type { IOfflinePricesPreferences } from "@/typings/local-storage";
import { getAppStorage, setAppStorage } from "@/utils/browser/storage/core";
import { formatDate } from "@/utils/format/strings";

const RADIUS_OPTIONS_KM = [2, 5, 10];

export default function OfflinePricesSettings() {
  const t = useTranslations("settings.preferences.offlinePrices");
  const locale = useLocale();
  const format = useFormatter();
  const labelId = useId();
  const radiusId = useId();
  const queryClient = useQueryClient();
  const places = useKeptPlaces();
  const isOnline = useOnlineStatus();
  const { data: held } = useHeldPrices();
  const noSpace =
    held?.noSpace ?? (held?.bytes === 0 && held?.names?.length === 0);
  const [saved, setSaved] = useState<IOfflinePricesPreferences>(
    () => getAppStorage().offlinePrices ?? {},
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const isOn = !saved.isOff;

  async function showHeld() {
    queryClient.removeQueries({ queryKey: NEARBY_PRICES_KEY });
    await queryClient.invalidateQueries(heldPricesQueryOptions());
  }

  async function update() {
    if (!places) return;

    setIsUpdating(true);

    if (!(await keepPricesNear(places, { force: true }))) {
      toast.error(t("failed"));
    }

    await showHeld();
    setIsUpdating(false);
  }

  function save(change: IOfflinePricesPreferences) {
    const next = { ...saved, ...change };

    setSaved(next);
    setAppStorage({ offlinePrices: next });
  }

  async function handleKeepChange(keep: boolean) {
    save({ isOff: !keep });

    if (keep) return update();

    await deleteOfflinePrices().catch(() => toast.error(t("notDeleted")));
    await showHeld();
  }

  return (
    <div className="space-y-2">
      <SettingRow
        className="py-2"
        label={<span id={labelId}>{t("keep")}</span>}
        control={
          <Switch
            checked={isOn}
            onCheckedChange={(keep) => void handleKeepChange(keep)}
            aria-labelledby={labelId}
          />
        }
      />

      {isOn && (
        <>
          <SettingRow
            className="py-2"
            label={<span id={radiusId}>{t("radius")}</span>}
            control={
              <Select
                disabled={isUpdating}
                value={String(saved.radiusKm ?? DEFAULT_RADIUS_KM)}
                onValueChange={(km) => {
                  save({ radiusKm: Number(km) });
                  void update();
                }}
              >
                <SelectTrigger className="w-28" aria-labelledby={radiusId}>
                  <SelectValue />
                </SelectTrigger>

                <SelectContent>
                  {RADIUS_OPTIONS_KM.map((km) => (
                    <SelectItem key={km} value={String(km)}>
                      {t("radiusOption", { km })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />

          <SettingRow
            className="py-2"
            label={
              <span className="font-normal text-muted-foreground" role="status">
                {noSpace
                  ? t("noSpace")
                  : held?.prices.length
                    ? t("held", {
                        size: format.number(held.bytes / 1e6, {
                          maximumFractionDigits: 1,
                        }),
                        date: formatDate(held.day, locale),
                      })
                    : t("empty")}
              </span>
            }
            description={
              !noSpace && held?.leftOut.length ? t("leftOut") : undefined
            }
            control={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUpdating || !isOnline || !places}
                onClick={() => void update()}
              >
                <RefreshCw
                  className={cn(isUpdating && "motion-safe:animate-spin")}
                  aria-hidden="true"
                />
                {isUpdating ? t("updating") : t("update")}
              </Button>
            }
          />
        </>
      )}

      {!isOn && (
        <p className="text-sm text-muted-foreground" role="status">
          {t("off")}
        </p>
      )}
    </div>
  );
}
