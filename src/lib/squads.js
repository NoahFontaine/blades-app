export const SQUADS = ["M1", "M2", "M3", "M4", "W1", "W2", "W3", "W4"];

export function squadColor(squad) {
  if (squad?.startsWith("M")) return "teal";
  if (squad?.startsWith("W")) return "blue";
  return "gray";
}
