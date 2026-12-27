import { useQuery } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { renderWithProviders } from "@/test/render";

const loadPrices = vi.fn<() => Promise<string>>();
const loadStores = vi.fn(() => Promise.resolve("stores"));

function PricesAndStores() {
  const prices = useQuery({ queryKey: ["prices"], queryFn: loadPrices });
  const stores = useQuery({ queryKey: ["stores"], queryFn: loadStores });

  return (
    <>
      <p>{prices.data}</p>
      <p>{stores.data}</p>
      {hasLoadFailed(prices) && <LoadFailedLine />}
    </>
  );
}

it("repeats only the loads that failed, then makes way for the data", async () => {
  loadPrices.mockRejectedValueOnce(new Error("down")).mockResolvedValue("1,29");
  renderWithProviders(<PricesAndStores />);

  expect(await screen.findByRole("status")).toHaveTextContent(
    "Učitavanje nije uspjelo.",
  );
  await screen.findByText("stores");

  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Pokušaj ponovno" }));

  expect(await screen.findByText("1,29")).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(loadStores).toHaveBeenCalledOnce();
});
