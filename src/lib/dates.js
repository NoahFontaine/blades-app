// Workout dates are plain YYYY-MM-DD days with no time zone. `new Date("2025-03-01")` means midnight
// UTC, which is the day before in the Americas, so always go through these helpers.

/** "YYYY-MM-DD" -> Date at local midnight, or null if it isn't a real day. */
export function parsePlainDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** "YYYY-MM-DD" -> localized label; falls back to the raw value. */
export function formatPlainDate(
  value,
  options = { weekday: "short", month: "short", day: "numeric", year: "numeric" }
) {
  const date = parsePlainDate(value);
  return date ? date.toLocaleDateString(undefined, options) : value || "Unknown date";
}

/** Newest first. YYYY-MM-DD strings sort correctly as text. */
export function sortByDateDesc(items) {
  return [...items].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

/** ISO 8601 week number plus its Monday and Sunday, or null for an invalid day. */
export function isoWeekInfo(value) {
  const date = parsePlainDate(value);
  if (!date) return null;
  const mondayOffset = (date.getDay() + 6) % 7;
  const weekStart = new Date(date.getFullYear(), date.getMonth(), date.getDate() - mondayOffset);
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  // The ISO year and week are those of the week's Thursday; UTC keeps DST out of the arithmetic.
  const thursday = Date.UTC(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 3);
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * 86400000)) + 1;
  return { week, year, weekStart, weekEnd };
}
