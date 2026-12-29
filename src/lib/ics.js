import ICAL from "ical.js";
import { addDays, startOfDay } from "./dates";

// Repeating events are imported as separate occurrences within this window around today.
const DAYS_BACK = 30;
const DAYS_AHEAD = 365;
// Stops a hostile or broken rule from freezing the page.
const MAX_STEPS = 50_000;
const MAX_OCCURRENCES = 1000;

/** The instant when clocks in `timeZone` show this wall time. */
function zonedTime({ year, month, day, hour, minute, second }, timeZone) {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const offsetAt = (instant) => {
    const p = Object.fromEntries(format.formatToParts(instant).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
  };
  // The second pass corrects the offset when a clock change lies in between.
  const guess = wall - offsetAt(wall);
  return new Date(wall - offsetAt(guess));
}

function knownTimeZone(name) {
  if (!name) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

/** Converts an ical.js time. `tzid` is used only when the file names a zone without defining it. */
function toDate(time, tzid) {
  const floating = time.zone === ICAL.Timezone.localTimezone;
  const zone = floating && knownTimeZone(tzid);
  return zone ? zonedTime(time, zone) : time.toJSDate();
}

const tzidOf = (component, property) =>
  component.getFirstProperty(property)?.getFirstParameter("tzid");

const isCancelled = (component) =>
  String(component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";

function toApi(item, uid, startTime, endTime) {
  const { component } = item;
  const event = {
    uid,
    title: item.summary?.trim() || "Busy",
    notes: item.description?.trim() || null,
    all_day: startTime.isDate,
  };
  if (startTime.isDate) {
    let end = endTime;
    if (!end.isDate || end.compare(startTime) <= 0) {
      end = startTime.clone();
      end.adjust(1, 0, 0, 0);
    }
    return { ...event, start: startTime.toString(), end: end.toString() };
  }
  const startZone = tzidOf(component, "dtstart");
  const start = toDate(startTime, startZone);
  let end = toDate(endTime, tzidOf(component, "dtend") ?? startZone);
  if (end <= start) end = new Date(start.getTime() + 60 * 60 * 1000); // no usable end: one hour
  return { ...event, start: start.toISOString(), end: end.toISOString() };
}

/** The API refuses a whole batch over one bad value, so such events are left out instead. */
function isUsable({ uid, start }) {
  const year = Number(start.slice(0, 4));
  return uid.length <= 1000 && year >= 1900 && year < 9999;
}

function expand(master, uid, windowStart, windowEnd) {
  const found = [];
  const startZone = tzidOf(master.component, "dtstart");
  const iterator = master.iterator();
  let complete = true;
  for (let step = 0; ; step++) {
    const next = iterator.next();
    if (!next) break;
    if (toDate(next, startZone) >= windowEnd) break;
    if (step >= MAX_STEPS || found.length >= MAX_OCCURRENCES) {
      complete = false;
      break;
    }
    const { item, startDate, endDate, recurrenceId } = master.getOccurrenceDetails(next);
    if (toDate(endDate, startZone) <= windowStart || isCancelled(item.component)) continue;
    // The original start names the occurrence, so it stays the same when one is moved.
    found.push(toApi(item, `${uid}/${recurrenceId}`, startDate, endDate));
  }
  return { found, complete };
}

/**
 * Reads .ics text into events for POST /events/import.
 * Returns `{events, skipped, truncated}`; throws an Error with a readable message for other text.
 */
export function parseIcs(text, now = new Date()) {
  let calendars;
  try {
    const parsed = ICAL.parse(text.trim());
    calendars = (Array.isArray(parsed[0]) ? parsed : [parsed]).map((c) => new ICAL.Component(c));
    if (calendars.some((c) => c.name !== "vcalendar")) throw new Error("Not a calendar");
  } catch (cause) {
    throw new Error("That isn't a valid .ics calendar.", { cause });
  }

  const windowStart = addDays(startOfDay(now), -DAYS_BACK);
  const windowEnd = addDays(startOfDay(now), DAYS_AHEAD);
  const events = new Map(); // by uid, because a file may repeat an event
  let skipped = 0;
  let truncated = false;

  for (const calendar of calendars) {
    const masters = new Map();
    const exceptions = [];
    for (const component of calendar.getAllSubcomponents("vevent")) {
      try {
        const item = new ICAL.Event(component, { strictExceptions: true, exceptions: [] });
        if (!item.startDate) throw new Error("No start");
        const uid =
          item.uid || `no-uid/${item.startDate}/${component.getFirstPropertyValue("summary") ?? ""}`;
        if (item.isRecurrenceException()) exceptions.push({ item, uid });
        else masters.set(uid, item);
      } catch {
        skipped++;
      }
    }

    for (const { item, uid } of exceptions) {
      const master = masters.get(uid);
      if (master?.isRecurring()) master.relateException(item);
      // A changed occurrence exported without its series
      else masters.set(`${uid}/${item.recurrenceId}`, item);
    }

    for (const [uid, item] of masters) {
      if (isCancelled(item.component)) continue;
      try {
        if (item.isRecurring()) {
          const { found, complete } = expand(item, uid, windowStart, windowEnd);
          found.forEach((event) => events.set(event.uid, event));
          if (!complete) truncated = true;
        } else {
          events.set(uid, toApi(item, uid, item.startDate, item.endDate));
        }
      } catch {
        skipped++;
      }
    }
  }
  const usable = [...events.values()].filter(isUsable);
  return { events: usable, skipped: skipped + events.size - usable.length, truncated };
}
