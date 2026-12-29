import { QueryClient } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse } from "axios";
import { createTranslator } from "next-intl";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import {
  showRefusedChanges,
  type RefusedTranslator,
} from "@/components/custom/offline/show-refused-changes";
import { getUsernameFix } from "@/components/custom/settings/username-fix";
import common from "@/i18n/messages/hr/common.json";
import type { IRefusedChange } from "@/lib/offline/queue/sending/drop-refused";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const t = createTranslator({
  locale: "hr",
  messages: { common },
  namespace: "common.offline.refusedChange",
}) as unknown as RefusedTranslator;

function refused(
  change: IRefusedChange["entry"]["change"],
  status: number,
  detail: string,
): IRefusedChange {
  return {
    entry: { change } as IRefusedChange["entry"],
    error: new AxiosError(detail, String(status), undefined, null, {
      status,
      data: { status, detail },
    } as AxiosResponse),
  };
}

describe("the message about a refused change", () => {
  it("offers to fix a taken username and says how many more there were", () => {
    showRefusedChanges(
      new QueryClient(),
      [
        refused({ kind: "listDelete", listId: "a" }, 403, "Zabranjeno."),
        refused(
          { kind: "profilePatch", data: { username: "iva" } },
          409,
          "Korisničko ime je zauzeto.",
        ),
      ],
      t,
    );

    const [title, options] = vi.mocked(toast.error).mock.calls[0];
    expect(title).toBe("Nije spremljeno");
    expect(options).toMatchObject({
      description: "Korisničko ime je zauzeto. i još 1 promjena",
      duration: Infinity,
      action: { label: "Popravi" },
    });

    (options!.action as unknown as { onClick: () => void }).onClick();

    expect(getUsernameFix()).toMatchObject({ patch: { username: "iva" } });
  });
  it("names the fields left unchanged without calling the tick a failure", () => {
    const change = refused(
      {
        kind: "itemPatch",
        listId: "a",
        itemId: "b",
        data: { amount: 4, isChecked: true },
      },
      403,
      "",
    );
    showRefusedChanges(
      new QueryClient(),
      [{ ...change, skipped: { itemName: "Kruh", fields: ["amount"] } }],
      t,
    );
    expect(toast.error).toHaveBeenLastCalledWith(
      "Nije spremljeno",
      expect.objectContaining({
        description: "Kruh (količina)",
        duration: Infinity,
      }),
    );
  });
});
