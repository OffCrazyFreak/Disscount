"use client";

import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { Reorder } from "motion/react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ModalShell } from "@/components/custom/modal/modal-shell";
import { Button } from "@/components/ui/button";
import AisleOrderRow from "@/features/shopping-lists/detail/components/aisles/aisle-order-row";
import { useAisleOrderDraft } from "@/features/shopping-lists/detail/components/aisles/use-aisle-order-draft";
import { shoppingListService } from "@/lib/api";
import type { ShoppingListDto } from "@/lib/api/types";

interface IAisleOrderButtonProps {
  shoppingList: ShoppingListDto;
}

export default function AisleOrderButton({
  shoppingList,
}: IAisleOrderButtonProps) {
  const t = useTranslations("shoppingListDetail.aisleOrder");
  const changes = shoppingListService.useListChanges();
  const [isOpen, setOpen] = useState(false);
  const draft = useAisleOrderDraft();

  function open() {
    draft.start(shoppingList.aisleOrder);
    setOpen(true);
  }

  function save() {
    setOpen(false);

    // PUT carries the whole request, so the title rides along; an empty order stores the default as null.
    changes
      .updateList(shoppingList.id, {
        title: shoppingList.title,
        aisleOrder: draft.isDefault ? [] : draft.order,
      })
      .then(
        () => toast.success(t("savedToast")),
        () => toast.error(t("failedToast")),
      );
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={t("open")}
        onClick={open}
      >
        <ArrowUpDown aria-hidden="true" />
      </Button>

      <ModalShell
        open={isOpen}
        onOpenChange={setOpen}
        size="sm"
        title={t("title")}
        description={t("description")}
        cancelLabel={t("cancel")}
        onCancel={() => setOpen(false)}
        submitLabel={t("save")}
        onSubmit={save}
        resetLabel={t("reset")}
        onReset={draft.reset}
        resetDisabled={draft.isDefault}
      >
        <Reorder.Group
          axis="y"
          values={draft.order}
          onReorder={draft.setOrder}
          className="space-y-1"
        >
          {draft.order.map((aisleId, index) => (
            <AisleOrderRow
              key={aisleId}
              aisleId={aisleId}
              position={index}
              total={draft.order.length}
              onMove={draft.move}
              onDrop={draft.announceDrop}
            />
          ))}
        </Reorder.Group>

        <p aria-live="polite" className="sr-only">
          {draft.announcement}
        </p>
      </ModalShell>
    </>
  );
}
