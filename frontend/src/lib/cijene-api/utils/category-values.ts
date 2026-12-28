/** An aisle's own id, or a type under its aisle, because an aisle and a type can share an id ("ready-meals"). */
export function typeValue(aisleId: string, typeId: string): string {
  return `${aisleId}/${typeId}`;
}

export function aisleOfValue(value: string): string {
  return value.split("/", 1)[0]!;
}

export function isTypeValue(value: string): boolean {
  return value.includes("/");
}

/** The backend's two comma-separated lists; a list with nothing in it is left out of the request. */
export function splitCategoryValues(values: string[] = []): {
  aisles?: string;
  types?: string;
} {
  const aisles = values.filter((value) => !isTypeValue(value));
  const types = values
    .filter(isTypeValue)
    .map((value) => value.slice(aisleOfValue(value).length + 1));

  return {
    aisles: aisles.join(",") || undefined,
    types: types.join(",") || undefined,
  };
}
