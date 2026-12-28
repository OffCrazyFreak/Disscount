import type { IStoreLocator } from "../store-location-types.js";
import { bosoLocator } from "./locators/boso-locator.js";
import { brankaLocator } from "./locators/branka-locator.js";
import { eurospinLocator } from "./locators/eurospin-locator.js";
import { kauflandLocator } from "./locators/kaufland-locator.js";
import { konzumLocator } from "./locators/konzum-locator.js";
import { ktcLocator } from "./locators/ktc-locator.js";
import { ntlLocator } from "./locators/ntl-locator.js";
import { plodineLocator } from "./locators/plodine-locator.js";
import { ribolaLocator } from "./locators/ribola-locator.js";
import { rotoLocator } from "./locators/roto-locator.js";
import { sparLocator } from "./locators/spar-locator.js";
import { stanicLocator } from "./locators/stanic-locator.js";
import { tisakLocator } from "./locators/tisak-locator.js";
import { tommyLocator } from "./locators/tommy-locator.js";
import { trgocentarLocator } from "./locators/trgocentar-locator.js";
import { trgovinaKrkLocator } from "./locators/trgovina-krk-locator.js";

// These publish no usable coordinates, so the DGU register and geocoders place them.
export const storeLocators: IStoreLocator[] = [
  bosoLocator,
  brankaLocator,
  eurospinLocator,
  kauflandLocator,
  konzumLocator,
  ktcLocator,
  ntlLocator,
  plodineLocator,
  ribolaLocator,
  rotoLocator,
  sparLocator,
  stanicLocator,
  tisakLocator,
  tommyLocator,
  trgocentarLocator,
  trgovinaKrkLocator,
];
