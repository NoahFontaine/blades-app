import { FITNESS_NAMES } from "./providers";

/** "WHOOP" for a synced workout, null for one the user entered. */
export const sourceName = ({ source }) =>
  Object.hasOwn(FITNESS_NAMES, source ?? "") ? FITNESS_NAMES[source] : null;

/** The sport, or the tracker's own name for an activity that isn't one of the app's sports. */
export function sportLabel({ sport, activity_name }) {
  if (sport !== "OTHER" || !activity_name) return sport || "Other";
  const name = activity_name.replaceAll("_", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Ids of one user's workouts that may have been both entered and synced: same date and sport. */
export function possibleDuplicates(workouts) {
  const bySlot = new Map();
  for (const workout of workouts) {
    const slot = `${workout.date}/${workout.sport}`;
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), workout]);
  }
  const both = [...bySlot.values()].filter((list) => list.some(sourceName) && !list.every(sourceName));
  return new Set(both.flat().map((workout) => workout.id));
}
