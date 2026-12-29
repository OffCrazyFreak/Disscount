import { resolveShoppingListAccess } from "@/features/shopping-lists/utils/shopping-list-access";
import { useKnownShoppingList } from "@/features/shopping-lists/hooks/use-known-shopping-list";

export function useShoppingListEditTarget(isEdit: boolean, id = "") {
  const {
    shoppingList,
    isLoading: loading,
    hasFailed,
  } = useKnownShoppingList(id, { enabled: isEdit });

  // Stricter than the API: renaming is withheld from non-owners, a product decision in docs/SHARING.md.
  const notOwner =
    !!shoppingList && !resolveShoppingListAccess(shoppingList.myAccess).isOwner;
  const isMissing = isEdit && !shoppingList && !loading && !hasFailed;

  return { shoppingList, loading, hasFailed, notFound: notOwner || isMissing };
}
