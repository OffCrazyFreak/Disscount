import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

import { followSavedValues } from "@/components/custom/settings/hooks/follow-saved-values";
import type { SettingsFormValues } from "@/components/custom/settings/settings-schema";

const SEEDED: SettingsFormValues = {
  username: "ana",
  acquisitionChannel: null,
  newsletter: false,
  feedbackContact: false,
  pinnedStores: ["konzum"],
  pinnedPlaces: [],
};

describe("followSavedValues", () => {
  it("takes another device's pins and keeps what was typed here", () => {
    const { result } = renderHook(() => useForm({ defaultValues: SEEDED }));
    act(() =>
      result.current.setValue("username", "eva", { shouldDirty: true }),
    );

    act(() =>
      followSavedValues(result.current, {
        ...SEEDED,
        pinnedStores: ["konzum", "lidl"],
      }),
    );

    expect(result.current.getValues()).toMatchObject({
      username: "eva",
      pinnedStores: ["konzum", "lidl"],
    });
  });
});
