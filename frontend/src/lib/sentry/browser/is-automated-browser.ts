/** Test runs fake and block requests, so their errors would hide the ones real visitors hit. */
export function isAutomatedBrowser(): boolean {
  return navigator.webdriver === true;
}
