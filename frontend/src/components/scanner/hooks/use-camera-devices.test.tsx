import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import useCameraDevices from "@/components/scanner/hooks/use-camera-devices";

afterEach(() => Reflect.deleteProperty(navigator, "mediaDevices"));

describe("useCameraDevices", () => {
  it("still lists the cameras in a browser that sends no device events", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        enumerateDevices: async () => [{ kind: "videoinput", deviceId: "a" }],
      },
      configurable: true,
    });

    const { result, unmount } = renderHook(useCameraDevices);

    await waitFor(() => expect(result.current.devices).toHaveLength(1));
    expect(unmount).not.toThrow();
  });
});
