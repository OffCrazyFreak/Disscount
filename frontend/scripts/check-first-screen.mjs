// Run after `next build`: the home page must show its content before any script, and start with few of them.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const HOME_PAGE = join(".next", "server", "app", "hr.html");
const MAX_SCRIPTS_KB = Number(process.argv[2]);

const html = readFileSync(HOME_PAGE, "utf8");
const heading = html.indexOf("<h1");
const firstHidden = html.indexOf('<div hidden id="S:');

const sources = new Set(
  [...html.matchAll(/<script src="\/_next\/([^"?]+)/g)].map(([, path]) => path),
);
const scriptsKb = Math.round(
  [...sources].reduce(
    (sum, path) =>
      sum + gzipSync(readFileSync(join(".next", path))).length / 1024,
    0,
  ),
);

const problems = [];

if (heading === -1) problems.push("the home page has no <h1>");

if (firstHidden !== -1 && firstHidden < heading) {
  problems.push(
    "the home page's content is hidden until scripts run; see scripts/show-finished-pages.mjs",
  );
}

if (sources.size === 0) problems.push("no scripts found in the home page");

if (scriptsKb > MAX_SCRIPTS_KB) {
  problems.push(
    `the home page starts with ${scriptsKb} KB of scripts, over the limit of ${MAX_SCRIPTS_KB} KB; load what the first screen does not need later`,
  );
}

for (const problem of problems) console.error(`First screen: ${problem}`);
if (problems.length > 0) process.exit(1);

console.log(`First screen: content shows at once, ${scriptsKb} KB of scripts`);
