"use client";

import type { ReactNode } from "react";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import SheetShell from "@/components/custom/modal/sheet/sheet-shell";
import SheetDivider from "@/components/custom/modal/sheet/sheet-divider";

interface IQuickActionsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the sheet for assistive tech; the summary carries it visually. */
  title: string;
  description: string;
  /** How the entity draws in this sheet; injected, since it is feature code. */
  summary?: ReactNode;
  /** False while the entity is still resolving, or for good if it never does. */
  hasEntity: boolean;
  isLoading?: boolean;
  /** The entity did not load, which is not the same as not existing. */
  hasFailed?: boolean;
  isOwnData?: boolean;
  emptyMessage: string;
  children?: ReactNode;
}

/** Kept entity-agnostic so products and shopping lists differ only in their summary and action rows. */
export default function QuickActionsSheet({
  open,
  onOpenChange,
  title,
  description,
  summary,
  hasEntity,
  isLoading = false,
  hasFailed = false,
  isOwnData = false,
  emptyMessage,
  children,
}: IQuickActionsSheetProps) {
  return (
    <SheetShell
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      // The summary names the entity better than a truncated title row could.
      srOnlyTitle
      description={description}
      // Without an entity the header's button is the only way out of a sheet a shared link opened.
      showCloseButton={!hasEntity}
      bodyClassName="gap-2"
    >
      {/* A summary of an entity that did not load would call it unknown. */}
      {!hasFailed && summary}

      {hasEntity ? (
        <>
          <SheetDivider className="mb-1" />

          {children}
        </>
      ) : hasFailed ? (
        <LoadFailed isOwnData={isOwnData} />
      ) : (
        !isLoading && (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        )
      )}
    </SheetShell>
  );
}
