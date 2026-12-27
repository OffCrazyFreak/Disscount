import { z } from "zod";

import type { Inventory } from "./inventory.js";

// Only the description: the owner of cijene.dev asked that its /v1 addresses are left alone.
const API_DESCRIPTION_URL = "https://api.cijene.dev/openapi.json";

const API_NAME = "cijene.dev API";

const descriptionSchema = z.object({
  info: z.object({ version: z.string() }),
  paths: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        parameters: z.array(z.object({ name: z.string() })).optional(),
      }),
    ),
  ),
  components: z.object({
    schemas: z.record(
      z.string(),
      z.object({ properties: z.record(z.string(), z.unknown()).optional() }),
    ),
  }),
});

/** The version, addresses, parameters and answer fields the API says it has. */
export async function apiDescription(
  url = API_DESCRIPTION_URL,
): Promise<Inventory> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });

  if (!response.ok) {
    throw new Error(`the API description answered ${response.status}`);
  }

  const { info, paths, components } = descriptionSchema.parse(
    await response.json(),
  );

  const addresses = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).flatMap(([method, { parameters = [] }]) => {
      const address = `${method.toUpperCase()} ${path}`;

      return [address, ...parameters.map(({ name }) => `${address}: ${name}`)];
    }),
  );
  const fields = Object.entries(components.schemas).flatMap(
    ([schema, { properties = {} }]) => [
      schema,
      ...Object.keys(properties).map((field) => `${schema}: ${field}`),
    ],
  );

  return { [API_NAME]: [`version ${info.version}`, ...addresses, ...fields] };
}
