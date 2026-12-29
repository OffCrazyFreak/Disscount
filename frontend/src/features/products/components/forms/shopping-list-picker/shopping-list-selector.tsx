import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import ScrollFade from "@/components/custom/common/scroll-fade/scroll-fade";
import { ShoppingListDto } from "@/lib/api/types";
import { commandFilter } from "@/utils/search/command-filter";
import { UseFormReturn, useWatch } from "react-hook-form";
import { AddToListFormData } from "@/features/products/typings/add-to-list";
import ShoppingListTrigger from "@/features/products/components/forms/shopping-list-picker/shopping-list-trigger";
import ShoppingListOption from "@/features/products/components/forms/shopping-list-picker/shopping-list-option";
import CreateListOption from "@/features/products/components/forms/shopping-list-picker/create-list-option";

interface IShoppingListSelectorProps {
  formField: UseFormReturn<AddToListFormData>;
  isLoadingLists: boolean;
  haveListsFailed?: boolean;
  sortedShoppingLists: ShoppingListDto[];
  selectedList: ShoppingListDto | undefined;
  onSelectList: (listId: string) => void;
}

export default function ShoppingListSelector({
  formField,
  isLoadingLists,
  haveListsFailed = false,
  sortedShoppingLists,
  selectedList,
  onSelectList,
}: IShoppingListSelectorProps) {
  const t = useTranslations("products");
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const customListTitle = useWatch({
    control: formField.control,
    name: "customListTitle",
  });
  // Local to the popover, so a search that ends without choosing "create" never reaches the saved draft.
  const [search, setSearch] = useState("");

  function handleOpenChange(isOpen: boolean) {
    if (isOpen)
      setSearch(
        formField.getValues("shoppingListId") === "new" ? customListTitle : "",
      );
    setOpen(isOpen);
  }

  return (
    <FormField
      control={formField.control}
      name="shoppingListId"
      render={({ field }) => (
        <FormItem required className="flex flex-col">
          <FormLabel>{t("listSelector.label")}</FormLabel>

          <Popover open={open} onOpenChange={handleOpenChange} modal={true}>
            <PopoverTrigger asChild>
              <FormControl>
                <ShoppingListTrigger
                  open={open}
                  isLoadingLists={isLoadingLists}
                  // "Create your first list" is only for someone known to have none.
                  hasShoppingLists={
                    sortedShoppingLists.length > 0 || haveListsFailed
                  }
                  isNewList={field.value === "new"}
                  customListTitle={customListTitle}
                  selectedList={selectedList}
                />
              </FormControl>
            </PopoverTrigger>

            <PopoverContent className="w-sm max-w-[75dvw]">
              <Command filter={commandFilter}>
                <CommandInput
                  placeholder={t("listSelector.searchPlaceholder")}
                  value={search}
                  onValueChange={setSearch}
                />
                {/* List only, so the top fade stays below the search box */}
                <div className="relative flex min-h-0 flex-col">
                  <CommandList ref={listRef} className="scroll-py-10">
                    <CommandEmpty>
                      <p>
                        {haveListsFailed
                          ? t("listSelector.loadFailed")
                          : t("listSelector.empty")}
                      </p>
                    </CommandEmpty>

                    {sortedShoppingLists.length > 0 && (
                      <CommandGroup heading={t("listSelector.existingLists")}>
                        {sortedShoppingLists.map((list) => (
                          <ShoppingListOption
                            key={list.id}
                            list={list}
                            isSelected={selectedList?.id === list.id}
                            onSelect={() => {
                              // The list goes first, or the title rule would flag the cleared title.
                              onSelectList(list.id);
                              formField.setValue("customListTitle", "", {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                              setOpen(false);
                            }}
                          />
                        ))}
                      </CommandGroup>
                    )}

                    {search.trim() && (
                      <CommandGroup heading={t("listSelector.newList")}>
                        <CreateListOption
                          customListTitle={search}
                          onSelect={() => {
                            // "new" goes first so the title is validated as a new list's.
                            onSelectList("new");
                            formField.setValue("customListTitle", search, {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                            setOpen(false);
                          }}
                        />
                      </CommandGroup>
                    )}
                  </CommandList>

                  <ScrollFade
                    targetRef={listRef}
                    side="top"
                    className="from-popover h-10"
                  />

                  <ScrollFade
                    targetRef={listRef}
                    className="from-popover h-10"
                  />
                </div>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />

          {haveListsFailed && (
            <LoadFailedLine
              message={t("listSelector.loadFailed")}
              className="justify-start p-0"
            />
          )}

          {/* The title has no input of its own, so its error shows here; `contents` adds no gap while empty. */}
          <FormField
            control={formField.control}
            name="customListTitle"
            render={() => (
              <FormItem className="contents">
                {/* An alert, because the trigger's aria-describedby points at the list field's message. */}
                <FormMessage role="alert" />
              </FormItem>
            )}
          />
        </FormItem>
      )}
    />
  );
}
