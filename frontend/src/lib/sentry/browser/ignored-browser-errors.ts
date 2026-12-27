/** Messages Sentry's browser SDK drops through ignoreErrors, which matches them anywhere in the event's message. */
export const IGNORED_BROWSER_ERRORS = [
  // Outlook's link scanner opens mailed links and rejects with its own RPC message, never a visitor's error.
  /Object Not Found Matching Id:\d+, MethodName:\w+, ParamCount:\d+/,
];
