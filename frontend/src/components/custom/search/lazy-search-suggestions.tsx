"use client";

import {
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
} from "react";

interface ILazySearchSuggestionsProps {
  query: string;
  /** The field itself, which works before its suggestions arrive */
  input: ReactElement;
  onPick: (query: string) => void;
}

type SuggestionsComponent = ComponentType<ILazySearchSuggestionsProps>;

/** Asked for as soon as the page runs, so the list is there before a thumb reaches the field. */
export default function LazySearchSuggestions(
  props: ILazySearchSuggestionsProps,
) {
  const [Loaded, setLoaded] = useState<SuggestionsComponent | null>(null);
  const [Shown, setShown] = useState<SuggestionsComponent | null>(null);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void import("@/components/custom/search/search-suggestions")
      .then((module) => {
        if (isCurrent) setLoaded(() => module.default);
      })
      // Searching works without suggestions, so a failed download needs no message.
      .catch(() => undefined);

    return () => {
      isCurrent = false;
    };
  }, []);

  // Swapping the field someone is typing in would close their keyboard.
  if (Loaded && !Shown && !isFocused) setShown(() => Loaded);

  if (Shown) return <Shown {...props} />;

  return (
    <div
      className="contents"
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
    >
      {props.input}
    </div>
  );
}
