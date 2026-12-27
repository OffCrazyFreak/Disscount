"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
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

// Kept for the page's life, so a field that mounts later, like the sheet's, has its list at once.
let loaded: SuggestionsComponent | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function loadSuggestions() {
  if (loaded) return;

  void import("@/components/custom/search/product/search-suggestions")
    .then((module) => {
      loaded = module.default;
      listeners.forEach((listener) => listener());
    })
    // Searching works without suggestions, so a failed download needs no message.
    .catch(() => undefined);
}

/** Asked for as soon as the page runs, so the list is there before a thumb reaches the field. */
export default function LazySearchSuggestions(
  props: ILazySearchSuggestionsProps,
) {
  const Loaded = useSyncExternalStore(
    subscribe,
    () => loaded,
    () => null,
  );
  const [Shown, setShown] = useState<SuggestionsComponent | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Focused before scripts ran, so no focus event told us.
    if (wrapperRef.current?.contains(document.activeElement)) {
      setIsFocused(true);
    }

    loadSuggestions();
  }, []);

  // Swapping the field someone is typing in would close their keyboard.
  if (Loaded && !Shown && !isFocused) setShown(() => Loaded);

  if (Shown) return <Shown {...props} />;

  return (
    <div
      ref={wrapperRef}
      className="contents"
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
    >
      {props.input}
    </div>
  );
}
