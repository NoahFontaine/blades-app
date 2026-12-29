import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Browser features Mantine and the charts use that jsdom doesn't have
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
});
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

window.HTMLElement.prototype.scrollIntoView = () => {};

// Tests must never reach a real server; each test installs its own fake.
globalThis.fetch = () => {
  throw new Error("Unexpected network call in a test");
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
