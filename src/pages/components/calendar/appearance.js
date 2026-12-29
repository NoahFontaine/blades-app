import { PROVIDER_NAMES } from "../../../lib/calendarCallback";

const SOURCES = {
  manual: { color: "teal", label: "Manual" },
  import: { color: "grape", label: "Imported" },
  google: { color: "indigo", label: "Google" },
  outlook: { color: "blue", label: "Outlook" },
};

/** How an event looks to this user: other people's show their name and "Busy". */
export function appearance(event, myId) {
  if (event.user.id !== myId) {
    return { color: "gray", label: "Busy", title: `${event.user.name}: Busy` };
  }
  return { ...(SOURCES[event.source] ?? SOURCES.manual), title: event.title };
}

export const canEdit = (event, myId) => event.editable && event.user.id === myId;

/** Synced events can't be edited or deleted, but their owner can remove them from Blades. */
export const canHide = (event, myId) =>
  event.user.id === myId && Object.hasOwn(PROVIDER_NAMES, event.source);
