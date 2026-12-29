import { expect, it } from "vitest";
import { possibleDuplicates, sourceName, sportLabel } from "./workouts";

const workout = (id, source, over) => ({ id, source, date: "2025-03-01", sport: "Rowing", ...over });

it("names the source of synced workouts only", () => {
  expect(sourceName({ source: "whoop" })).toBe("WHOOP");
  expect(sourceName({ source: "manual" })).toBeNull();
  expect(sourceName({})).toBeNull();
});

it.each([
  [{ sport: "Rowing", activity_name: "rowing" }, "Rowing"],
  [{ sport: "OTHER", activity_name: "functional_fitness" }, "Functional fitness"],
  [{ sport: "OTHER", activity_name: null }, "OTHER"],
  [{ sport: null }, "Other"],
])("labels %o as %s", (input, label) => expect(sportLabel(input)).toBe(label));

it("finds entered and synced workouts of the same date and sport", () => {
  const list = [
    workout("m1", "manual"),
    workout("w1", "whoop"),
    workout("m2", "manual", { date: "2025-03-02" }),
    workout("w2", "whoop", { date: "2025-03-02", sport: "Running" }),
    workout("m3", "manual", { date: "2025-03-03" }),
    workout("m4", "manual", { date: "2025-03-03" }),
    workout("w3", "whoop", { date: "2025-03-04" }),
    workout("w4", "whoop", { date: "2025-03-04" }),
  ];
  expect([...possibleDuplicates(list)]).toEqual(["m1", "w1"]);
});
