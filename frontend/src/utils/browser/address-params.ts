/** Changes what stands after `?` through the History API: no server render, and the hash survives. */
export function writeAddressParams(
  params: URLSearchParams,
  mode: "push" | "replace",
) {
  const queryString = params.toString();
  // The browser's own path, because a route's name has no language prefix.
  const { pathname, search, hash } = window.location;
  const address = `${pathname}${queryString && `?${queryString}`}${hash}`;

  const isSame = new URLSearchParams(search).toString() === queryString;

  // Searching the same words again would otherwise leave Back a step that changes nothing.
  if (mode === "push" && !isSame) window.history.pushState(null, "", address);
  else window.history.replaceState(null, "", address);
}
