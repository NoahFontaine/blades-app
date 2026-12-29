import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatPlainDate, isoWeekInfo, parsePlainDate, sortByDateDesc } from "./dates";

const ZONES = [
  ["Pacific/Honolulu", 600],
  ["America/New_York", 300],
  ["UTC", 0],
  ["Pacific/Auckland", -780],
  ["Pacific/Kiritimati", -840],
];

describe.each(ZONES)("plain dates in %s", (zone, januaryOffset) => {
  beforeEach(() => vi.stubEnv("TZ", zone));

  it("runs in that zone", () => {
    expect(new Date(2025, 0, 15).getTimezoneOffset()).toBe(januaryOffset);
  });

  it.each([
    ["2025-01-01", 2025, 0, 1],
    ["2025-03-09", 2025, 2, 9],
    ["2025-12-31", 2025, 11, 31],
  ])("keeps %s on its day", (text, year, month, day) => {
    const date = parsePlainDate(text);
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([year, month, day]);
    expect(formatPlainDate(text, { day: "numeric" })).toBe(String(day));
  });

  it("finds the ISO week, also around new year and clock changes", () => {
    expect(isoWeekInfo("2024-12-30")).toMatchObject({ week: 1, year: 2025 });
    expect(isoWeekInfo("2027-01-01")).toMatchObject({ week: 53, year: 2026 });
    const { week, weekStart, weekEnd } = isoWeekInfo("2025-03-09"); // a Sunday
    expect([week, weekStart.getDate(), weekEnd.getDate()]).toEqual([10, 3, 9]);
  });
});

describe("invalid and unsorted dates", () => {
  it.each([null, undefined, "", "2025-02-30", "2025-1-1", "2025-01-01T00:00:00Z"])("rejects %s", (v) =>
    expect(parsePlainDate(v)).toBeNull()
  );

  it("shows something for a bad date", () => {
    expect(formatPlainDate("soon")).toBe("soon");
    expect(formatPlainDate(null)).toBe("Unknown date");
  });

  it("sorts newest first without changing the input", () => {
    const input = [{ date: "2025-01-02" }, { date: "2025-10-01" }, { date: "2024-12-31" }];
    expect(sortByDateDesc(input).map((w) => w.date)).toEqual(["2025-10-01", "2025-01-02", "2024-12-31"]);
    expect(input[0].date).toBe("2025-01-02");
  });
});
