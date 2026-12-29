import { useLocale, useTranslations } from "next-intl";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { BasketStore } from "@/lib/api/schemas";
import type { CatalogItem } from "@/features/shopping-lists/utils/catalog-items";
import { itemForKey } from "@/features/shopping-lists/detail/utils/stores/basket-plan-request";
import { formatPrice } from "@/utils/price/price";

interface INearbyStoreItemsTableProps {
  store: BasketStore;
  items: CatalogItem[];
}

export default function NearbyStoreItemsTable({
  store,
  items,
}: INearbyStoreItemsTableProps) {
  const t = useTranslations("shoppingListDetail.stores");
  const locale = useLocale();

  function lineFor(item: CatalogItem) {
    return store.lines.find((line) => itemForKey([item], line.key));
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="font-bold">{t("table.product")}</TableHead>
          <TableHead className="font-bold text-center">
            {t("table.quantity")}
          </TableHead>
          <TableHead className="font-bold text-center">
            {t("table.price")}
          </TableHead>
          <TableHead className="font-bold text-center">
            {t("table.total")}
          </TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {items.map((item) => {
          const line = lineFor(item);

          return (
            <TableRow key={item.id}>
              <TableCell className="whitespace-normal">{item.name}</TableCell>
              <TableCell className="text-center">{item.amount}</TableCell>
              {line ? (
                <>
                  <TableCell className="text-center">
                    {formatPrice(line.unitPrice.amountCents / 100, locale)}
                  </TableCell>
                  <TableCell className="text-center">
                    {formatPrice(line.total.amountCents / 100, locale)}
                  </TableCell>
                </>
              ) : (
                <TableCell colSpan={2} className="text-center text-gray-500">
                  {t("nearby.notHere")}
                </TableCell>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
