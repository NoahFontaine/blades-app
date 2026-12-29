import ICAL from "ical.js";
import { addDays, parsePlainDate, startOfDay } from "./dates";

// Use readIcs from ./readIcs.js in the app. A repeating rule that never matches, such as every
// 30 February, keeps ical.js searching forever, so parseIcs may only run where it can be stopped.

// Repeating events are imported as separate occurrences within this window around today.
const DAYS_BACK = 30;
const DAYS_AHEAD = 365;
const MAX_STEPS = 50_000;
const MAX_OCCURRENCES = 1000; // per series
const MAX_EVENTS = 5000;
// The API's limits. It cuts longer texts itself, but every occurrence would carry them there.
const TITLE_LENGTH = 200;
const NOTES_LENGTH = 5000;

const LOCAL_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Problems with the whole file. The message is meant for the user. */
class IcsError extends Error {}

// ---------- Time zones ----------

/** A zone the file names but doesn't define, taken from the browser's own time zone data. */
class BrowserTimezone extends ICAL.Timezone {
  constructor(tzid, timeZone) {
    super({ tzid });
    this.format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  }

  offsetAt(instant) {
    const p = Object.fromEntries(this.format.formatToParts(instant).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
  }

  /** Seconds between UTC and this wall time. */
  utcOffset({ year, month, day, hour, minute, second }) {
    const wall = Date.UTC(year, month - 1, day, hour, minute, second);
    // The second pass corrects the offset when a clock change lies in between.
    return this.offsetAt(wall - this.offsetAt(wall)) / 1000;
  }
}

function registerZone(tzid, localZone) {
  if (ICAL.TimezoneService.has(tzid)) return;
  let zone;
  try {
    zone = new BrowserTimezone(tzid, tzid);
  } catch {
    zone = new BrowserTimezone(tzid, localZone); // an unknown name: read it as local time
  }
  ICAL.TimezoneService.register(zone, tzid);
}

/**
 * Gives every date-time a real zone before ical.js reads it. Without one it can't compare the time
 * with UTC values, and exclusions, moved occurrences and end dates written in UTC would be missed.
 */
function prepareZones(component, localZone) {
  const defined = new Set(
    component.parent.getAllSubcomponents("vtimezone").map((z) => z.getFirstPropertyValue("tzid"))
  );
  for (const property of component.getAllProperties()) {
    const [, , type, value] = property.jCal;
    if (type !== "date-time" || String(value).endsWith("Z")) continue;
    let tzid = property.getFirstParameter("tzid");
    if (!tzid) {
      tzid = localZone;
      property.setParameter("tzid", tzid);
    }
    if (!defined.has(tzid)) registerZone(tzid, localZone);
  }

  const start = component.getFirstPropertyValue("dtstart");
  if (!start || start.isDate) return;
  for (const property of component.getAllProperties("rrule")) {
    const { until } = property.getFirstValue();
    if (!until || until.zone === ICAL.Timezone.utcTimezone) continue;
    // Without a zone of its own the end is in the event's zone, and a plain date includes that day.
    if (until.isDate) {
      until.isDate = false;
      until.hour = 23;
      until.minute = 59;
      until.second = 59;
    }
    until.zone = start.zone;
  }
}

// ---------- Events ----------

const isCancelled = (component) =>
  String(component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";

/** Cuts text without leaving half of an emoji, which the API would refuse. */
const cut = (text, length) => text?.trim().slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

function toApi(item, uid, startTime, endTime) {
  const event = {
    uid,
    title: cut(item.summary, TITLE_LENGTH) || "Busy",
    notes: cut(item.description, NOTES_LENGTH) || null,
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
  const start = startTime.toJSDate();
  let end = endTime.toJSDate();
  if (end <= start) end = new Date(start.getTime() + 60 * 60 * 1000); // no usable end: one hour
  return { ...event, start: start.toISOString(), end: end.toISOString() };
}

/** The API refuses a whole batch over one bad value, so such events are left out instead. */
function isUsable({ uid, start, end, all_day }) {
  const inRange = (value) => /^(19|[2-8]\d)\d\d-/.test(value); // 1900 to 8999
  if (uid.length > 1000 || !inRange(start) || !inRange(end)) return false;
  return !all_day || Boolean(parsePlainDate(start) && parsePlainDate(end));
}

function expand(master, uid, windowStart, windowEnd) {
  const found = [];
  const iterator = master.iterator();
  for (let step = 0; ; step++) {
    const next = iterator.next();
    if (!next || next.toJSDate() >= windowEnd) return { found, complete: true };
    if (step >= MAX_STEPS || found.length >= MAX_OCCURRENCES) return { found, complete: false };
    const { item, startDate, endDate, recurrenceId } = master.getOccurrenceDetails(next);
    if (endDate.toJSDate() <= windowStart || isCancelled(item.component)) continue;
    // The original start names the occurrence, so it stays the same when one is moved.
    found.push(toApi(item, `${uid}/${recurrenceId}`, startDate, endDate));
  }
}

/**
 * Reads .ics text into events for POST /events/import. Can run forever, see the top of this file.
 * Returns `{events, skipped, truncated}`; throws an Error with a readable message for other text.
 */
export function parseIcs(text, { now = new Date(), localZone = LOCAL_ZONE } = {}) {
  let calendars;
  try {
    const parsed = ICAL.parse(text.trim());
    calendars = (Array.isArray(parsed[0]) ? parsed : [parsed]).map((c) => new ICAL.Component(c));
    if (calendars.some((c) => c.name !== "vcalendar")) throw new Error("Not a calendar");
  } catch (cause) {
    throw new IcsError("That isn't a valid .ics calendar.", { cause });
  }

  const windowStart = addDays(startOfDay(now), -DAYS_BACK);
  const windowEnd = addDays(startOfDay(now), DAYS_AHEAD);
  const events = new Map(); // by uid, because a file may repeat an event
  let skipped = 0;
  let truncated = false;

  function add(event) {
    if (!isUsable(event)) {
      skipped++;
      return;
    }
    events.set(event.uid, event);
    if (events.size > MAX_EVENTS) {
      throw new IcsError(
        `That calendar has more than ${MAX_EVENTS} events. Export a shorter period and import that.`
      );
    }
  }

  for (const calendar of calendars) {
    const masters = new Map();
    const exceptions = [];
    for (const component of calendar.getAllSubcomponents("vevent")) {
      try {
        prepareZones(component, localZone);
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
      try {
        if (isCancelled(item.component)) continue;
        if (item.isRecurring()) {
          const { found, complete } = expand(item, uid, windowStart, windowEnd);
          found.forEach(add);
          if (!complete) truncated = true;
        } else {
          add(toApi(item, uid, item.startDate, item.endDate));
        }
      } catch (err) {
        if (err instanceof IcsError) throw err;
        skipped++;
      }
    }
  }
  return { events: [...events.values()], skipped, truncated };
}
