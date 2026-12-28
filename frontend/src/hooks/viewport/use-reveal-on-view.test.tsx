import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRevealOnView } from "@/hooks/viewport/use-reveal-on-view";

function Revealed() {
  const ref = useRef<HTMLParagraphElement>(null);
  const phase = useRevealOnView(ref, 0.2);

  return (
    <p ref={ref} data-phase={phase ?? "drawn"}>
      content
    </p>
  );
}

function topIs(top: number) {
  return { top } as DOMRect;
}

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Element.prototype as Partial<Element>).checkVisibility;
});

describe("useRevealOnView", () => {
  it("measures the box of a skipped section, never what is inside it", () => {
    Element.prototype.checkVisibility = () => false;
    const measured: string[] = [];
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        measured.push(this.tagName);
        return topIs(5000);
      },
    );

    const { getByText } = render(
      <div data-skippable>
        <Revealed />
      </div>,
    );

    expect(measured).toEqual(["DIV"]);
    expect(getByText("content").dataset.phase).toBe("waiting");
  });

  it("leaves what is on screen at load as the server drew it", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      topIs(100),
    );

    const { getByText } = render(<Revealed />);

    expect(getByText("content").dataset.phase).toBe("drawn");
  });
});
