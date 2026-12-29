import * as api from "./api";
import { CALENDAR_NAMES, FITNESS_NAMES } from "./lib/providers";

// Calendars and fitness trackers are connected in the same way. This is what differs.

export const CALENDARS = {
  names: CALENDAR_NAMES,
  list: () => api.listConnections(),
  connect: (provider) => api.connectCalendar(provider),
  complete: (provider, body) => api.completeCalendar(provider, body),
  sync: (provider) => api.syncCalendar(provider),
  disconnect: (provider) => api.disconnectCalendar(provider),
  // Squad mates' events change without a sync of one's own, so an open calendar is reloaded regularly.
  reloadWhileOpen: true,
  home: "/crew",
  homeLabel: "Back to the calendar",
};

export const FITNESS = {
  names: FITNESS_NAMES,
  list: () => api.listFitnessConnections(),
  connect: (provider) => api.connectFitness(provider),
  complete: (provider, body) => api.completeFitness(provider, body),
  sync: (provider) => api.syncFitness(provider),
  disconnect: (provider) => api.disconnectFitness(provider),
  reloadWhileOpen: false,
  home: "/workouts",
  homeLabel: "Back to your workouts",
};
