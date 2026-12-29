import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseIcs } from "./ics";

const NOW = new Date("2025-03-05T12:00:00Z");
const event = (...lines) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const calendar = (...parts) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:test", ...parts, "END:VCALENDAR", ""].join("\r\n");
const read = (...parts) => parseIcs(calendar(...parts), NOW);

// A made-up zone name, so only the definition in the file can explain it: UTC+2, or +3 in summer
const CLUB_ZONE = `BEGIN:VTIMEZONE
TZID:Club Time
BEGIN:STANDARD
DTSTART:19701025T040000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
TZOFFSETFROM:+0300
TZOFFSETTO:+0200
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T030000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
TZOFFSETFROM:+0200
TZOFFSETTO:+0300
END:DAYLIGHT
END:VTIMEZONE`.replaceAll("\n", "\r\n");

beforeEach(() => vi.stubEnv("TZ", "America/New_York"));

describe("parseIcs", () => {
  it("joins folded lines and unescapes text", () => {
    const { events } = read(
      event(
        "UID:a",
        "DTSTART:20250310T140000Z",
        "DTEND:20250310T150000Z",
        "SUMMARY:Long out",
        " ing\\, then coffee",
        "DESCRIPTION:Line one\\nLine two\\; end"
      )
    );
    expect(events).toEqual([
      {
        uid: "a",
        title: "Long outing, then coffee",
        notes: "Line one\nLine two; end",
        start: "2025-03-10T14:00:00.000Z",
        end: "2025-03-10T15:00:00.000Z",
        all_day: false,
      },
    ]);
  });

  it.each([
    ["UTC", "DTSTART:20250310T090000Z", "2025-03-10T09:00:00.000Z"],
    ["local time without a zone", "DTSTART:20250310T090000", "2025-03-10T13:00:00.000Z"],
    ["a zone defined in the file", "DTSTART;TZID=Club Time:20250310T090000", "2025-03-10T07:00:00.000Z"],
    ["its summer time", "DTSTART;TZID=Club Time:20250710T090000", "2025-07-10T06:00:00.000Z"],
    ["a named zone without definition", "DTSTART;TZID=Europe/Paris:20250710T090000", "2025-07-10T07:00:00.000Z"],
    ["an unknown zone as local time", "DTSTART;TZID=Nowhere:20250310T090000", "2025-03-10T13:00:00.000Z"],
  ])("reads %s", (_name, start, expected) => {
    const { events } = read(CLUB_ZONE, event("UID:a", start, "DURATION:PT90M"));
    expect(events[0].start).toBe(expected);
    expect(new Date(events[0].end) - new Date(events[0].start)).toBe(90 * 60 * 1000);
  });

  it("reads all-day dates with an exclusive end", () => {
    const { events } = read(
      event("UID:a", "DTSTART;VALUE=DATE:20250310", "DTEND;VALUE=DATE:20250312"),
      event("UID:b", "DTSTART;VALUE=DATE:20250310")
    );
    expect(events.map((e) => [e.start, e.end, e.all_day])).toEqual([
      ["2025-03-10", "2025-03-12", true],
      ["2025-03-10", "2025-03-11", true],
    ]);
  });

  it("expands a series at its own clock time, minus exclusions, with stable ids", () => {
    const series = event(
      "UID:s",
      "DTSTART;TZID=America/New_York:20250304T060000",
      "DTEND;TZID=America/New_York:20250304T070000",
      "RRULE:FREQ=WEEKLY;COUNT=4",
      "EXDATE;TZID=America/New_York:20250318T060000"
    );
    const { events } = read(series);
    expect(events.map((e) => e.start)).toEqual([
      "2025-03-04T11:00:00.000Z",
      "2025-03-11T10:00:00.000Z", // after the clocks changed
      "2025-03-25T10:00:00.000Z",
    ]);
    expect(new Set(events.map((e) => e.uid)).size).toBe(3);
    const later = parseIcs(calendar(series), new Date("2025-03-20T12:00:00Z")).events;
    expect(later.map((e) => e.uid)).toEqual(events.map((e) => e.uid));
  });

  it("applies moved and cancelled occurrences, keeping the moved one's id", () => {
    const series = event("UID:s", "DTSTART:20250304T060000Z", "DTEND:20250304T070000Z", "RRULE:FREQ=DAILY;COUNT=3", "SUMMARY:Erg");
    const plain = read(series).events;
    const { events } = read(
      series,
      event("UID:s", "RECURRENCE-ID:20250305T060000Z", "DTSTART:20250305T180000Z", "DTEND:20250305T190000Z", "SUMMARY:Erg (late)"),
      event("UID:s", "RECURRENCE-ID:20250306T060000Z", "DTSTART:20250306T060000Z", "STATUS:CANCELLED")
    );
    expect(events.map((e) => [e.title, e.start])).toEqual([
      ["Erg", "2025-03-04T06:00:00.000Z"],
      ["Erg (late)", "2025-03-05T18:00:00.000Z"],
    ]);
    expect(events[1].uid).toBe(plain[1].uid);
  });

  it("limits an endless series to the window, and still imports an old single event", () => {
    const { events, truncated } = read(
      event("UID:s", "DTSTART:20100101T060000Z", "DURATION:PT1H", "RRULE:FREQ=DAILY"),
      event("UID:old", "DTSTART:20200101T060000Z", "DURATION:PT1H")
    );
    const series = events.filter((e) => e.uid.startsWith("s/"));
    expect(series[0].start.slice(0, 10)).toBe("2025-02-03");
    expect(series.at(-1).start.slice(0, 10)).toBe("2026-03-04");
    expect(events.some((e) => e.uid === "old")).toBe(true);
    expect(truncated).toBe(false);
  });

  it("cuts short a rule made to run forever", () => {
    const { truncated } = read(event("UID:s", "DTSTART:20250301T000000Z", "DURATION:PT1S", "RRULE:FREQ=SECONDLY"));
    expect(truncated).toBe(true);
  });

  it("skips what it can't read and keeps the rest", () => {
    const { events, skipped } = read(
      event("UID:a", "SUMMARY:No start"),
      event("UID:b", "DTSTART:20250310T090000Z", "DTEND:20250310T100000Z")
    );
    expect(events.map((e) => e.uid)).toEqual(["b"]);
    expect(skipped).toBe(1);
  });

  it.each(["", "hello", "<html></html>"])("rejects %o", (text) =>
    expect(() => parseIcs(text, NOW)).toThrow("isn't a valid .ics calendar")
  );
});
