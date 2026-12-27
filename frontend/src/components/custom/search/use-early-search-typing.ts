import { useLayoutEffect, useState, type RefObject } from "react";

import { productSearchDraft } from "@/components/custom/search/search-draft-store";

/** Marks a field a prebuilt page shows before scripts run; React replaces it, text and focus included. */
export const STAND_IN_ATTRIBUTE = "data-search-stand-in";

interface IEarlyTyping {
  text: string;
  /** What holds the stand-in being typed in, and then the field that replaces it */
  focusedPlace: Element | null;
}

function readStandIns(): IEarlyTyping | null {
  if (typeof document === "undefined") return null;

  const inputs = [
    ...document.querySelectorAll<HTMLInputElement>(
      `[${STAND_IN_ATTRIBUTE}] input`,
    ),
  ];
  const focused = inputs.find((input) => input === document.activeElement);

  return {
    text: (focused ?? inputs.find((input) => input.value))?.value ?? "",
    focusedPlace:
      focused?.closest(`[${STAND_IN_ATTRIBUTE}]`)?.parentElement ?? null,
  };
}

/** Carries what was typed before scripts ran into the field that takes over. */
export function useEarlySearchTyping(
  inputRef: RefObject<HTMLInputElement | null>,
) {
  // Read while rendering, because the stand-in is gone once this field is in the page.
  const [early] = useState(readStandIns);

  useLayoutEffect(() => {
    if (early?.text) productSearchDraft.type(early.text);
    if (!early?.focusedPlace) return;

    const place = inputRef.current?.form?.parentElement?.parentElement;
    if (place === early.focusedPlace) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [early, inputRef]);
}
