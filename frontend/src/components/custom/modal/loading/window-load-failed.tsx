"use client";

import { useTranslations } from "next-intl";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useModalFocusRestore } from "@/components/custom/modal/use-modal-focus-restore";
import { closeModalUrl } from "@/lib/modal/modal-navigation";

export interface IWindowLoadFailedProps {
  open: boolean;
  /** Left out by a window that lives in the address, which closing takes it out of. */
  onOpenChange?: (open: boolean) => void;
  /** Left out, the page reloads, because a browser does not download failed code again. */
  onRetry?: () => void;
  isOwnData?: boolean;
}

/** In place of a window that cannot open, so the page behind it stays. */
export default function WindowLoadFailed({
  open,
  onOpenChange,
  onRetry,
  isOwnData,
}: IWindowLoadFailedProps) {
  const t = useTranslations("common.loadFailed");
  const focusRestore = useModalFocusRestore();

  function changeOpen(isOpen: boolean) {
    if (onOpenChange) onOpenChange(isOpen);
    else if (!isOpen) closeModalUrl();
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent aria-describedby={undefined} {...focusRestore}>
        <DialogTitle className="sr-only">{t("title")}</DialogTitle>

        <LoadFailed
          isOwnData={isOwnData}
          onRetry={onRetry ?? (() => window.location.reload())}
        />
      </DialogContent>
    </Dialog>
  );
}
