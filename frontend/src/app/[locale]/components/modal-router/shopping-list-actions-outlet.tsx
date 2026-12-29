"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import useLingeringTarget, {
  SHEET_EXIT_MS,
} from "@/app/[locale]/components/modal-router/use-lingering-target";
import type { ShoppingListDto } from "@/lib/api/types";
import type { ModalTarget } from "@/lib/modal/modal-registry";

const ShoppingListActionsSheet = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/features/shopping-lists/components/shopping-list-actions-sheet"),
    ),
  { ssr: false },
);

const DeleteListConfirm = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/app/[locale]/components/modal-router/delete-list-confirm"),
      { isInAddress: false },
    ),
  { ssr: false },
);

interface IShoppingListActionsOutletProps {
  target: ModalTarget | null;
}

/** Here because a Radix dialog nested in the drawer is dismissed by its own overlay press. */
export default function ShoppingListActionsOutlet({
  target,
}: IShoppingListActionsOutletProps) {
  const [pendingDelete, setPendingDelete] = useState<ShoppingListDto | null>(
    null,
  );

  const active = target?.name === "shopping-list-actions" ? target : null;
  const rendered = useLingeringTarget(active, SHEET_EXIT_MS);

  return (
    <>
      {rendered && (
        <ShoppingListActionsSheet
          open={!!active}
          id={rendered.id}
          onRequestDelete={setPendingDelete}
        />
      )}

      {pendingDelete && (
        <DeleteListConfirm
          open
          onOpenChange={(open) => !open && setPendingDelete(null)}
          shoppingList={pendingDelete}
          onDone={() => setPendingDelete(null)}
        />
      )}
    </>
  );
}
