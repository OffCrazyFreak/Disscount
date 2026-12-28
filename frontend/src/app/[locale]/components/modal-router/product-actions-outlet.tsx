"use client";

import dynamic from "next/dynamic";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import useLingeringTarget, {
  SHEET_EXIT_MS,
} from "@/app/[locale]/components/modal-router/use-lingering-target";
import type { ModalTarget } from "@/lib/modal/modal-registry";

const ProductActionsSheet = dynamic(
  () =>
    loadWindow(
      () =>
        import("@/features/products/components/forms/product-actions-sheet"),
    ),
  { ssr: false },
);

interface IProductActionsOutletProps {
  target: ModalTarget | null;
}

/** Outside the signed-in branch, since a shared link must open for anyone; gated actions raise the gate. */
export default function ProductActionsOutlet({
  target,
}: IProductActionsOutletProps) {
  const active = target?.name === "product-actions" ? target : null;
  const rendered = useLingeringTarget(active, SHEET_EXIT_MS);

  if (!rendered) return null;

  return <ProductActionsSheet open={!!active} ean={rendered.ean} />;
}
