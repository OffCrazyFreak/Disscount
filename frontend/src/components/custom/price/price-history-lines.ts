import { createElement } from "react";

import { ChartDataPoint } from "@/typings/chart-data";

// The data row's key for a line's store count, next to its price.
export function storesKey(dataKey: string): string {
  return `${dataKey}:stores`;
}

interface IDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  stroke?: string;
}

// A step line draws nothing for a price held one day between gaps, so that day gets a dot; no animation for 30 lines.
export function stepLineProps(data: ChartDataPoint[], dataKey: string) {
  function isPriced(index: number) {
    return typeof data[index]?.[dataKey] === "number";
  }

  return {
    type: "stepAfter" as const,
    connectNulls: false,
    isAnimationActive: false,
    dot: ({ cx, cy, index = 0, stroke }: IDotProps) =>
      createElement("circle", {
        key: `${dataKey}-${index}`,
        cx,
        cy,
        r:
          isPriced(index) && !isPriced(index - 1) && !isPriced(index + 1)
            ? 2
            : 0,
        fill: stroke,
      }),
  };
}
