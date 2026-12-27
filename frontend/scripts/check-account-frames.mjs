// Run after `next build`: these pages are copied for everyone, so each must be built once, before any visitor, and signed out.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PAGES = ["shopping-lists", "watchlist", "digital-cards"];
const LOCALES = ["hr", "en", "it", "sl", "de"];
// Next marks a page that read a cookie, a header or an address query as dynamic and leaves it out of this list.
const { routes } = JSON.parse(
  readFileSync(join(".next", "prerender-manifest.json"), "utf8"),
);

/** One in the header and one on the sign-in screen itself. */
function loginButtonsIn(file) {
  return (
    readFileSync(file, "utf8").match(/<svg[^>]*lucide-log-in/g)?.length ?? 0
  );
}

const problems = [];

for (const page of PAGES.flatMap((name) =>
  LOCALES.map((locale) => `${locale}/${name}`),
)) {
  const file = join(".next", "server", "app", `${page}.html`);

  if (routes[`/${page}`]?.initialRevalidateSeconds !== false) {
    problems.push(`/${page} is no longer built once for everyone`);
  } else if (loginButtonsIn(file) < 2) {
    problems.push(`/${page} does not open on its sign-in screen`);
  }
}

for (const problem of problems) console.error(`Account frames: ${problem}`);
if (problems.length > 0) process.exit(1);

console.log("Account frames: the same signed-out page for everyone");
