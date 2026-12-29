"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";

import { shoppingListService } from "@/lib/api";
import { useGetProductByName } from "@/lib/cijene-api";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { listWriteFailed } from "@/lib/offline/writes/list-write-failed";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { useDebouncedValue } from "@/hooks/state/use-debounced-value";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

// Algolia's autocomplete guide puts the comfortable range at 200 to 300 ms.
const SUGGESTION_DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;
const SUGGESTION_LIMIT = 8;

export function useQuickAddItem(listId: string) {
  const tUi = useTranslations("ui");
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const query = useDebouncedValue(text.trim(), SUGGESTION_DEBOUNCE_MS);
  // Checks the live text too, so a retyped field never shows old suggestions during the debounce.
  const live = text.trim().toLowerCase();
  const settled = query.toLowerCase();
  const hasQuery =
    live.length >= MIN_QUERY_LENGTH &&
    settled.length >= MIN_QUERY_LENGTH &&
    (live.startsWith(settled) || settled.startsWith(live));
  const [lastAdded, setLastAdded] = useState({ name: "", count: 0 });

  const suggestionsQuery = useGetProductByName({
    q: hasQuery ? query : "",
    limit: SUGGESTION_LIMIT,
  });
  const hasFailed = hasQuery && hasLoadFailed(suggestionsQuery);
  // Offline the previous search's products would stay under the new text.
  const suggestions =
    hasQuery && !hasFailed ? (suggestionsQuery.data?.products ?? []) : [];
  const changes = shoppingListService.useListChanges();

  function addTypedText() {
    const name = text.trim();
    if (!name) return;

    setText("");
    // Resolves once stored on the device; a refusal from the server shows on the row later.
    changes.addItem(listId, { name, amount: 1, isChecked: false }).then(
      () => setLastAdded((previous) => ({ name, count: previous.count + 1 })),
      (error: Error) => {
        // Hand the text back unless the user already started the next item.
        setText((current) => current || name);
        listWriteFailed(error, tUi);
      },
    );
  }

  function pickSuggestion(product: ProductResponse) {
    setText("");
    // The modal reads the product by EAN; without the seed it refetches it and opens empty offline.
    queryClient.setQueryData(
      CIJENE_QUERY_KEYS.productByEan(product.ean),
      product,
    );
    openModalUrl({ name: "add-to-list", ean: product.ean, listId });
  }

  return {
    text,
    setText,
    suggestions,
    lastAdded,
    isSearching: hasQuery && suggestionsQuery.isFetching,
    hasSearched: hasQuery && !hasFailed && suggestionsQuery.isFetched,
    hasFailed,
    addTypedText,
    pickSuggestion,
  };
}
