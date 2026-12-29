import { notifications } from "@mantine/notifications";

export function notifyError(title, err) {
  if (err?.removedFromClub) return; // the invite screen says it all
  notifications.show({ color: "red", title, message: err?.message || "Please try again.", autoClose: 8000 });
}

export function notifySuccess(message, autoClose = 4000) {
  notifications.show({ color: "teal", message, autoClose });
}
