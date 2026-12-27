const paths = new Set<string>();

function toPath(href: string) {
  return href.split(/[?#]/, 1)[0];
}

export function rememberLoadedAhead(href: string) {
  paths.add(toPath(href));
}

export function wasLoadedAhead(path: string) {
  return paths.has(path);
}

export function forgetLoadedAhead(path: string) {
  paths.delete(path);
}
