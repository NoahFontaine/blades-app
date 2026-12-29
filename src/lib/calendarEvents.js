// The calendar works with events whose `start` and `end` are Dates, `end` exclusive. For all-day
// events they are local midnights, so the event covers the same days in every time zone.
import { addDays, formatPlainDate, parsePlainDate, startOfDay, toPlainDate } from "./dates";

export function fromApi(event) {
  const { all_day: allDay, ...rest } = event;
  const parse = allDay ? parsePlainDate : (value) => new Date(value);
  return { ...rest, allDay, start: parse(event.start), end: parse(event.end) };
}

/** The opposite of fromApi, for the times only. */
export function timesForApi({ allDay, start, end }) {
  const format = allDay ? toPlainDate : (date) => date.toISOString();
  return { start: format(start), end: format(end), all_day: allDay };
}

export function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function toTimeInput(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function atTime(plainDate, time) {
  const day = parsePlainDate(plainDate);
  const match = /^(\d{2}):(\d{2})/.exec(time ?? "");
  if (!day || !match) return null;
  // Not midnight plus minutes: that would be an hour off on days when the clocks change.
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), +match[1], +match[2]);
}

// ---------- Form ----------

/** Form values for an event. All-day events show their last day, not the exclusive end. */
export function toForm({ title = "", notes = "", allDay = false, start, end }) {
  return {
    title: title ?? "",
    notes: notes ?? "",
    allDay,
    startDate: toPlainDate(start),
    endDate: toPlainDate(allDay ? addDays(end, -1) : end),
    startTime: allDay ? "09:00" : toTimeInput(start),
    endTime: allDay ? "10:00" : toTimeInput(end),
  };
}

/** Returns `{body}` for the API or `{error}` to show. */
export function fromForm(form) {
  let start, end;
  if (form.allDay) {
    const last = parsePlainDate(form.endDate);
    if (!parsePlainDate(form.startDate) || !last) return { error: "Choose a start and end date." };
    if (form.endDate < form.startDate) return { error: "The end can't be before the start." };
    start = form.startDate;
    end = toPlainDate(addDays(last, 1));
  } else {
    const from = atTime(form.startDate, form.startTime);
    const to = atTime(form.endDate, form.endTime);
    if (!from || !to) return { error: "Choose a start and end date and time." };
    if (to <= from) return { error: "The end must be after the start." };
    start = from.toISOString();
    end = to.toISOString();
  }
  return {
    body: {
      title: form.title.trim() || "Busy",
      notes: form.notes.trim() || null,
      start,
      end,
      all_day: form.allDay,
    },
  };
}

const TIME_FIELDS = ["allDay", "startDate", "endDate", "startTime", "endTime"];

/**
 * Drops the times from an edit that didn't touch them. The form shows minutes only and can't tell
 * the two 01:30s apart when clocks go back, so sending them would quietly move the event.
 */
export function changesOnly(body, form, original) {
  if (TIME_FIELDS.some((field) => form[field] !== original[field])) return body;
  return { title: body.title, notes: body.notes };
}

// ---------- Layout ----------

export function overlapsDay(event, day) {
  return event.start < addDays(day, 1) && event.end > startOfDay(day);
}

const minuteOfDay = (date) => date.getHours() * 60 + date.getMinutes();
const MIN_VISIBLE_MINUTES = 25;

/**
 * Places a day's timed events: `top` and `bottom` in minutes of that day, and side-by-side lanes for
 * overlaps. An event crossing midnight gets a piece on each day.
 */
export function layoutDay(events, day) {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(day, 1);
  const pieces = events
    .filter((event) => !event.allDay && overlapsDay(event, day))
    .map((event) => {
      const top = event.start <= dayStart ? 0 : minuteOfDay(event.start);
      const bottom = event.end >= dayEnd ? 1440 : minuteOfDay(event.end);
      // When clocks go back an event can end at an earlier clock time than it started.
      return { event, top, bottom: Math.max(bottom, top + MIN_VISIBLE_MINUTES) };
    })
    .sort((a, b) => a.top - b.top);

  const laneEnds = [];
  for (const piece of pieces) {
    const free = laneEnds.findIndex((end) => end <= piece.top);
    piece.lane = free === -1 ? laneEnds.length : free;
    laneEnds[piece.lane] = piece.bottom;
  }
  return pieces.map((piece) => ({ ...piece, laneCount: laneEnds.length }));
}

/** "All day", "09:00 – 10:00", or with dates when it runs past one day. */
export function describeTime({ allDay, start, end }) {
  const day = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (allDay) {
    const last = addDays(end, -1);
    return last > start ? `All day, ${day(start)} – ${day(last)}` : "All day";
  }
  if (toPlainDate(start) === toPlainDate(end)) return `${formatTime(start)} – ${formatTime(end)}`;
  return `${day(start)} ${formatTime(start)} – ${day(end)} ${formatTime(end)}`;
}

/** The same with the weekday and date, for places that don't show the day. */
export function describeWhen({ allDay, start, end }) {
  const day = (date) => formatPlainDate(toPlainDate(date));
  if (allDay) {
    const last = addDays(end, -1);
    return `${day(start)}${last > start ? ` – ${day(last)}` : ""}, all day`;
  }
  if (toPlainDate(start) === toPlainDate(end)) {
    return `${day(start)}, ${formatTime(start)} – ${formatTime(end)}`;
  }
  return `${day(start)}, ${formatTime(start)} – ${day(end)}, ${formatTime(end)}`;
}
