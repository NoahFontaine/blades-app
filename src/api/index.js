import { auth } from "../lib/firebase";
import { authErrorMessage } from "../lib/authErrors";
import { ApiError, createApiClient } from "./client";

async function getToken(forceRefresh) {
  await auth.authStateReady();
  if (!auth.currentUser) throw new ApiError("You are signed out. Sign in again.", 401);
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch (cause) {
    throw new ApiError(authErrorMessage(cause), 0, { cause });
  }
}

const send = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE, getToken });

let forbiddenListener = null;

/**
 * `listener` runs after a 403 and resolves to whether the user turns out to be no longer in the club.
 * Such errors get `removedFromClub: true`, because the app then shows the invite screen instead.
 */
export function onForbidden(listener) {
  forbiddenListener = listener;
  return () => {
    if (forbiddenListener === listener) forbiddenListener = null;
  };
}

export async function request(path, options) {
  try {
    return await send(path, options);
  } catch (err) {
    // For /join a 403 is a wrong code
    if (err.status === 403 && path !== "/join" && forbiddenListener) {
      err.removedFromClub = await forbiddenListener();
    }
    throw err;
  }
}

// Endpoints from BladeAPI/API_CONTRACT.md
export const getMe = () => request("/me");
export const putMe = (body) => request("/me", { method: "PUT", body });
export const patchMe = (body) => request("/me", { method: "PATCH", body });
export const joinClub = (code) => request("/join", { method: "POST", body: { code } });
export const listUsers = () => request("/users");
export const setUserRole = (id, role) =>
  request(`/users/${encodeURIComponent(id)}/role`, { method: "PATCH", body: { role } });
export const removeMember = (id) =>
  request(`/users/${encodeURIComponent(id)}/membership`, { method: "DELETE" });
export const getInvite = () => request("/invite");
export const rotateInvite = () => request("/invite/rotate", { method: "POST" });

export const listWorkouts = (query) => request("/workouts", { query });
export const createWorkout = (body) => request("/workouts", { method: "POST", body });
export const deleteWorkout = (id) =>
  request(`/workouts/${encodeURIComponent(id)}`, { method: "DELETE" });

export const listEvents = (query) => request("/events", { query });
export const createEvent = (body) => request("/events", { method: "POST", body });
export const updateEvent = (id, body) =>
  request(`/events/${encodeURIComponent(id)}`, { method: "PATCH", body });
export const deleteEvent = (id) => request(`/events/${encodeURIComponent(id)}`, { method: "DELETE" });
export const importEvents = (events) =>
  request("/events/import", { method: "POST", body: { events } });

export const listHiddenTimes = () => request("/hidden-times");
export const hideTime = (body) => request("/hidden-times", { method: "POST", body });
export const restoreHiddenTime = (id) =>
  request(`/hidden-times/${encodeURIComponent(id)}`, { method: "DELETE" });

export const listConnections = () => request("/calendar/connections");
export const connectCalendar = (provider) =>
  request(`/calendar/${provider}/connect`, { method: "POST" });
export const completeCalendar = (provider, body) =>
  request(`/calendar/${provider}/complete`, { method: "POST", body });
export const syncCalendar = (provider) => request(`/calendar/${provider}/sync`, { method: "POST" });
export const disconnectCalendar = (provider) =>
  request(`/calendar/${provider}`, { method: "DELETE" });

export const listFitnessConnections = () => request("/fitness/connections");
export const connectFitness = (provider) =>
  request(`/fitness/${provider}/connect`, { method: "POST" });
export const completeFitness = (provider, body) =>
  request(`/fitness/${provider}/complete`, { method: "POST", body });
export const syncFitness = (provider) => request(`/fitness/${provider}/sync`, { method: "POST" });
export const shareFitness = (provider, shared) =>
  request(`/fitness/${provider}`, { method: "PATCH", body: { shared } });
export const disconnectFitness = (provider) =>
  request(`/fitness/${provider}`, { method: "DELETE" });
export const listHiddenWorkouts = () => request("/fitness/hidden-workouts");
export const hideWorkout = (id) =>
  request(`/fitness/hidden-workouts/${encodeURIComponent(id)}`, { method: "PUT" });
export const restoreWorkout = (id) =>
  request(`/fitness/hidden-workouts/${encodeURIComponent(id)}`, { method: "DELETE" });
