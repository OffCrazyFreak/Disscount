import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import StretchedLink from "@/components/custom/common/controls/stretched-link";

vi.mock("@/components/custom/common/links/intent-link", () => ({
  default: (props: React.ComponentProps<"a">) => <a {...props} />,
}));

describe("StretchedLink", () => {
  it("reports only a click that leaves this page", () => {
    const onNavigate = vi.fn(() => false);
    render(
      <StretchedLink href="#product" onNavigate={onNavigate}>
        Mlijeko
      </StretchedLink>,
    );
    const link = screen.getByRole("link", { name: "Mlijeko" });

    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { metaKey: true });
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledOnce();
  });
});
