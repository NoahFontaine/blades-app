import { lazy } from "react";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import LazyPage from "./LazyPage";

const show = (load) => {
  const Page = lazy(load);
  render(
    <MantineProvider env="test">
      <LazyPage>
        <Page />
      </LazyPage>
    </MantineProvider>
  );
};

it("shows a loader, then the page", async () => {
  show(async () => ({ default: () => "The page" }));
  expect(screen.getByLabelText("Loading")).toBeInTheDocument();
  expect(await screen.findByText("The page")).toBeInTheDocument();
});

it("offers a reload when the page's code can't be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // React logs what the boundary catches
  show(() => Promise.reject(new Error("Failed to fetch dynamically imported module")));
  expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
});
