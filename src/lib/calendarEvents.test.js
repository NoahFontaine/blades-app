import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changesOnly, fromApi, fromForm, layoutDay, overlapsDay, toForm } from "./calendarEvents";
import { addDays, startOfWeek, toOffsetIso, toPlainDate } from "./dates";

const inZone = (zone) => {
  beforeEach(() => vi.stubEnv("TZ", zone));
  afterEach(() => vi.unstubAllEnvs());
};
const form = (over) => ({
  title: "",
  notes: "",
  allDay: false,
  startDate: "2025-03-08",
  endDate: "2025-03-08",
  startTime: "09:00",
  endTime: "10:00",
  ...over,
});
const timed = (start, end, id = start) =>
  fromApi({ id, start, end, all_day: false, title: "x", notes: null });
const allDay = (start, end) => fromApi({ id: start, start, end, all_day: true, title: "x", notes: null });
const place = (events, day) =>
  layoutDay(events, day).map(({ top, bottom, lane, laneCount }) => [top, bottom, lane, laneCount]);

describe("New York, where clocks change on 2025-03-09 and 2025-11-02", () => {
  inZone("America/New_York");

  it("keeps clock times on both sides of a change", () => {
    expect(fromForm(form()).body.start).toBe("2025-03-08T14:00:00.000Z");
    const after = form({ startDate: "2025-03-09", endDate: "2025-03-09" });
    expect(fromForm(after).body.start).toBe("2025-03-09T13:00:00.000Z");
  });

  it("counts calendar days, not 24 hours", () => {
    expect(toPlainDate(addDays(new Date(2025, 10, 1), 2))).toBe("2025-11-03");
    expect(addDays(new Date(2025, 2, 8), 2).getHours()).toBe(0);
    expect(toPlainDate(startOfWeek(new Date(2025, 2, 9, 23)))).toBe("2025-03-03");
  });

  it("asks for a week with each end's own offset", () => {
    const monday = new Date(2025, 2, 3);
    expect(toOffsetIso(monday)).toBe("2025-03-03T00:00:00-05:00");
    expect(toOffsetIso(addDays(monday, 7))).toBe("2025-03-10T00:00:00-04:00");
  });

  it("uses the local day late in the evening", () => {
    // 02:00 UTC on the 5th
    expect(toForm(timed("2025-03-05T02:00:00Z", "2025-03-05T03:00:00Z"))).toMatchObject({
      startDate: "2025-03-04",
      startTime: "21:00",
    });
  });

  it("splits an event that crosses midnight", () => {
    const night = timed("2025-03-05T03:00:00Z", "2025-03-05T11:30:00Z"); // 22:00 to 06:30
    expect(place([night], new Date(2025, 2, 4))).toEqual([[1320, 1440, 0, 1]]);
    expect(place([night], new Date(2025, 2, 5))).toEqual([[0, 390, 0, 1]]);
    expect(place([night], new Date(2025, 2, 6))).toEqual([]);
  });

  it("doesn't spill into the next day when ending at midnight", () => {
    const late = timed("2025-03-05T03:00:00Z", "2025-03-05T05:00:00Z"); // 22:00 to 00:00
    expect(place([late], new Date(2025, 2, 4))).toEqual([[1320, 1440, 0, 1]]);
    expect(overlapsDay(late, new Date(2025, 2, 5))).toBe(false);
  });

  it("keeps an event visible when it ends at an earlier clock time", () => {
    // 01:30 before the change to 01:15 after it
    const [[top, bottom]] = place(
      [timed("2025-11-02T05:30:00Z", "2025-11-02T06:15:00Z")],
      new Date(2025, 10, 2)
    );
    expect(top).toBe(90);
    expect(bottom).toBeGreaterThan(top);
  });

  it("doesn't send times that weren't edited", () => {
    // The second 01:30; the form alone would turn it into the first.
    const original = toForm(timed("2025-11-02T06:30:00Z", "2025-11-02T07:30:00Z"));
    const renamed = { ...original, title: "New" };
    expect(changesOnly(fromForm(renamed).body, renamed, original)).toEqual({ title: "New", notes: null });
    const moved = { ...original, endTime: "04:00" };
    expect(changesOnly(fromForm(moved).body, moved, original)).toHaveProperty("start");
  });
});

describe.each(["Pacific/Honolulu", "UTC", "Pacific/Auckland"])("all-day events in %s", (zone) => {
  inZone(zone);

  it("cover their days and not the exclusive end", () => {
    const camp = allDay("2025-04-05", "2025-04-07"); // clocks change in Auckland on the 6th
    const covered = [4, 5, 6, 7].map((day) => overlapsDay(camp, new Date(2025, 3, day)));
    expect(covered).toEqual([false, true, true, false]);
  });

  it("show the last day in the form and send the day after", () => {
    const shown = toForm(allDay("2025-12-31", "2026-01-01"));
    expect(shown).toMatchObject({ startDate: "2025-12-31", endDate: "2025-12-31" });
    expect(fromForm(shown).body).toMatchObject({ start: "2025-12-31", end: "2026-01-01", all_day: true });
  });
});

describe("form problems", () => {
  it.each([
    [{ endTime: "09:00" }, /after the start/],
    [{ endTime: "" }, /Choose/],
    [{ startDate: null }, /Choose/],
    [{ allDay: true, endDate: "2025-03-07" }, /before the start/],
  ])("%o", (over, message) => expect(fromForm(form(over)).error).toMatch(message));

  it("allows an event past midnight, and fills in an empty title", () => {
    const { body } = fromForm(form({ startTime: "22:00", endDate: "2025-03-09", endTime: "01:00" }));
    expect(new Date(body.end) - new Date(body.start)).toBe(3 * 3600 * 1000);
    expect(body).toMatchObject({ title: "Busy", notes: null });
  });
});

it("puts overlapping events side by side and reuses free lanes", () => {
  const day = new Date(2025, 5, 2);
  const at = (hour, end) =>
    timed(new Date(2025, 5, 2, hour).toISOString(), new Date(2025, 5, 2, end).toISOString());
  expect(place([at(9, 11), at(10, 12), at(11, 13)], day).map((p) => p.slice(2))).toEqual([
    [0, 2],
    [1, 2],
    [0, 2],
  ]);
});
