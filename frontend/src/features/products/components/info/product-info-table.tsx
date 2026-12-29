"use client";

import { ProductResponse } from "@/lib/cijene-api/schemas";
import {
  type IProductInfoField,
  useProductInfoFields,
} from "@/features/products/hooks/use-product-info-fields";

interface IProductInfoTableProps {
  product: ProductResponse;
}

function renderField(field: IProductInfoField) {
  return (
    <>
      <span className="font-bold">{field.label}</span> {field.value}
    </>
  );
}

export default function ProductInfoTable({ product }: IProductInfoTableProps) {
  const { brand, barcode, quantity, prices, unitPrices } =
    useProductInfoFields(product);

  return (
    <div className="border border-gray-300 rounded-lg overflow-hidden bg-background shadow-2xs">
      <table className="w-full text-sm table-fixed">
        <tbody>
          <tr className="flex flex-col sm:table-row">
            <td className="p-2 border-b sm:border-b-0 sm:border-r flex-1">
              {renderField(brand)}
            </td>
            <td className="p-2 flex-1">{renderField(barcode)}</td>
          </tr>

          {(quantity || prices) && (
            <tr className="flex flex-col sm:table-row border-y">
              {quantity && (
                <td
                  colSpan={prices ? 1 : 2}
                  className={
                    prices
                      ? "p-2 border-b sm:border-b-0 sm:border-r flex-1"
                      : "p-2 flex-1"
                  }
                >
                  {renderField(quantity)}
                </td>
              )}
              {prices && (
                <td colSpan={quantity ? 1 : 2} className="p-2 flex-1">
                  {renderField(prices)}
                </td>
              )}
            </tr>
          )}

          {unitPrices && (
            <tr className="flex flex-col sm:table-row">
              <td className="p-2 flex-1">{renderField(unitPrices)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
