import { createContext, useContext } from "react";

export const ProfileContext = createContext(null);

/** `{status: "loading" | "ready" | "error", profile, isCoach, error, retry, updateSquad}` */
export function useProfile() {
  return useContext(ProfileContext);
}
