import { z } from "zod";

import type { Inventory } from "./inventory.js";

// Only the description: the owner of cijene.dev asked that its /v1 addresses are left alone.
const API_DESCRIPTION_URL = "https://api.cijene.dev/openapi.json";

const API_NAME = "cijene.dev API";

// A path also holds a summary, a description and shared parameters beside its methods.
const METHODS = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

const parametersSchema = z
  .array(z.object({ name: z.string().optional(), $ref: z.string().optional() }))
  .default([]);

const operationSchema = z.object({
  parameters: parametersSchema,
  requestBody: z.unknown().optional(),
  responses: z.unknown().optional(),
});

const descriptionSchema = z.object({
  info: z.object({ version: z.string() }),
  paths: z.record(z.string(), z.record(z.string(), z.unknown())),
  components: z
    .object({ schemas: z.record(z.string(), z.unknown()).default({}) })
    .default({ schemas: {} }),
});

/** The names under every "properties" inside a schema, a nested one as "store.name". */
function fieldNames(node: unknown, prefix = ""): string[] {
  if (typeof node !== "object" || node === null) return [];
  if (Array.isArray(node)) {
    return node.flatMap((item) => fieldNames(item, prefix));
  }

  return Object.entries(node).flatMap(([key, value]) => {
    if (key !== "properties" || typeof value !== "object" || value === null) {
      return fieldNames(value, prefix);
    }

    return Object.entries(value).flatMap(([field, schema]) => [
      `${prefix}${field}`,
      ...fieldNames(schema, `${prefix}${field}.`),
    ]);
  });
}

function parameterNames(parameters: unknown): string[] {
  return parametersSchema
    .parse(parameters)
    .map(({ name, $ref }) => name ?? $ref ?? "unnamed");
}

function pathParts(path: string, item: Record<string, unknown>): string[] {
  const shared = parameterNames(item.parameters);

  return Object.entries(item)
    .filter(([method]) => METHODS.has(method))
    .flatMap(([method, value]) => {
      const { parameters, requestBody, responses } =
        operationSchema.parse(value);
      const address = `${method.toUpperCase()} ${path}`;
      const names = [
        ...shared,
        ...parameterNames(parameters),
        ...fieldNames(requestBody, "sent "),
        ...fieldNames(responses, "answered "),
      ];

      return [address, ...names.map((name) => `${address}: ${name}`)];
    });
}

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

  const parts = [
    `version ${info.version}`,
    ...Object.entries(paths).flatMap(([path, item]) => pathParts(path, item)),
    ...Object.entries(components.schemas).flatMap(([name, schema]) => [
      name,
      ...fieldNames(schema).map((field) => `${name}: ${field}`),
    ]),
  ];

  return { [API_NAME]: [...new Set(parts)] };
}
