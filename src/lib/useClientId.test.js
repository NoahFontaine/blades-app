import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useClientId } from "./useClientId";

it("keeps the id for a retry, and changes it for new content or after a save", () => {
  const { clientIdFor, renewClientId } = renderHook(() => useClientId()).result.current;
  const first = clientIdFor({ a: 1 });
  expect(clientIdFor({ a: 1 })).toBe(first);
  const changed = clientIdFor({ a: 2 });
  expect(changed).not.toBe(first);
  renewClientId();
  expect(clientIdFor({ a: 2 })).not.toBe(changed);
});
