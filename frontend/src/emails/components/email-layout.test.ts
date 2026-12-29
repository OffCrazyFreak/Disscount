import { existsSync } from "node:fs";

import { render } from "react-email";
import { expect, it } from "vitest";

import ActionEmail from "@/emails/components/action-email";
import CodeEmail from "@/emails/components/code-email";
import {
  codePreviewProps,
  previewProps,
} from "@/emails/_preview/preview-props";

it.each([
  ["an email with a button", ActionEmail(previewProps("verification"))],
  ["an email with a code", CodeEmail(codePreviewProps())],
])("heads %s with a logo that mail apps can load", async (_, email) => {
  const html = await render(email);
  const [, path] = html.match(/src="https?:\/\/[^/"]+(\/[^"]+)"/) ?? [];

  expect(path).toBe("/email/logo-white.png");
  expect(existsSync(`public${path}`)).toBe(true);
  expect(html).toContain('alt="pingai"');
  expect(html.match(/<h1/g)).toHaveLength(1);
});
