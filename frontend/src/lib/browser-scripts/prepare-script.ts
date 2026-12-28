import { SENTRY_APPLICATION_KEY } from "../sentry/application-key";

interface ISourceMap {
  mappings?: string;
  sections?: { offset: { line: number; column: number } }[];
}

// Chrome then compiles the file's functions on another thread instead of during the page's start.
const COMPILE_AHEAD = "//# allFunctionsCalledOnLoad";

// Sentry looks its key up by file, so one tag does the work of the tag it would put in every module.
const APPLICATION_TAG = `!function(){try{var e=globalThis;(e._sentryModuleMetadata=e._sentryModuleMetadata||{})[(new e.Error).stack]={${JSON.stringify(`_sentryBundlerPluginAppKey:${SENTRY_APPLICATION_KEY}`)}:!0}}catch(e){}}();`;

// The map library alone is over 1 MB, and compiling all of it would cost a small phone its memory.
const COMPILE_AHEAD_LIMIT = 300_000;

/** Goes into the file names, because installed apps keep a script by its name after the added lines change. */
export const PREPARATION_VERSION = [
  COMPILE_AHEAD,
  COMPILE_AHEAD_LIMIT,
  APPLICATION_TAG,
].join();

export function prepareScript(code: string): {
  code: string;
  addedLines: number;
} {
  // A build that reuses its cache can hand the same file over twice.
  if (code.includes(APPLICATION_TAG)) return { code, addedLines: 0 };

  const added =
    code.length > COMPILE_AHEAD_LIMIT
      ? [APPLICATION_TAG]
      : [COMPILE_AHEAD, APPLICATION_TAG];

  return { code: [...added, code].join("\n"), addedLines: added.length };
}

/** Without this, every error report would point that many lines too low. */
export function moveSourceMapDown(json: string, lines: number): string {
  const map = JSON.parse(json) as ISourceMap;

  if (map.sections) for (const { offset } of map.sections) offset.line += lines;
  else map.mappings = ";".repeat(lines) + (map.mappings ?? "");

  return JSON.stringify(map);
}

/** The bundler names a script and its map differently, so only the script knows which one is its own. */
export function sourceMapNameOf(code: string): string | undefined {
  const name = /\n\/\/# sourceMappingURL=([^\s?]+)\S*\s*$/.exec(code)?.[1];

  return name && decodeURIComponent(name);
}
