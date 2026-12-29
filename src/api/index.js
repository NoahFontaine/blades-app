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

export const request = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE, getToken });

// Endpoints from BladeAPI/API_CONTRACT.md
export const putMe = (body) => request("/me", { method: "PUT", body });
export const patchMe = (body) => request("/me", { method: "PATCH", body });
export const listUsers = () => request("/users");
export const setUserRole = (id, role) =>
  request(`/users/${encodeURIComponent(id)}/role`, { method: "PATCH", body: { role } });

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

export const listConnections = () => request("/calendar/connections");
export const connectCalendar = (provider) =>
  request(`/calendar/${provider}/connect`, { method: "POST" });
export const completeCalendar = (provider, body) =>
  request(`/calendar/${provider}/complete`, { method: "POST", body });
export const syncCalendar = (provider) => request(`/calendar/${provider}/sync`, { method: "POST" });
export const disconnectCalendar = (provider) =>
  request(`/calendar/${provider}`, { method: "DELETE" });
