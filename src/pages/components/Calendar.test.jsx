import { MantineProvider } from "@mantine/core";
import { Notifications, notifications } from "@mantine/notifications";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../api";
import { ApiError } from "../../api/client";
import { addDays, startOfWeek, toOffsetIso, toPlainDate } from "../../lib/dates";
import { goToSite } from "../../lib/navigation";
import { ProfileContext } from "../../profileContext";
import Calendar from "./Calendar";

vi.mock("../../api");
vi.mock("../../lib/navigation");

const ME = { id: "1", name: "Sam Rower" };
const today = new Date();
const at = (hour) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate(), hour).toISOString();
const event = (over) => ({
  id: "e1",
  user: ME,
  title: "Physio",
  notes: null,
  start: at(9),
  end: at(10),
  all_day: false,
  source: "manual",
  editable: true,
  ...over,
});
const google = (over) => ({
  provider: "google",
  configured: true,
  connected: true,
  needs_reconnect: false,
  last_synced_at: null,
  last_error: null,
  ...over,
});
const fail = (message = "Server trouble") => new ApiError(message, 500);
const block = (title) =>
  [...document.querySelectorAll(".cal-ev")].find((el) => el.textContent.startsWith(title));

async function show({ squad = "M1", role = "athlete" } = {}) {
  const value = { profile: { ...ME, squad, role }, isCoach: role === "coach", status: "ready" };
  render(
    <MantineProvider env="test">
      <Notifications />
      <ProfileContext.Provider value={value}>
        <Calendar />
      </ProfileContext.Provider>
    </MantineProvider>
  );
  await waitFor(() => expect(api.listEvents).toHaveBeenCalled());
  await act(async () => {});
}

beforeEach(() => {
  notifications.cleanQueue();
  notifications.clean();
  api.listEvents.mockReset().mockResolvedValue([event()]);
  api.listConnections.mockReset().mockResolvedValue([]);
});

describe("events", () => {
  it("loads the visible week, and the next one", async () => {
    await show();
    const monday = startOfWeek(today);
    const week = (start) => ({ from: toOffsetIso(start), to: toOffsetIso(addDays(start, 7)) });
    expect(api.listEvents).toHaveBeenLastCalledWith({ ...week(monday), scope: "me", squad: undefined });
    await userEvent.click(screen.getByLabelText("Next week"));
    expect(api.listEvents).toHaveBeenLastCalledWith(expect.objectContaining(week(addDays(monday, 7))));
  });

  it("ignores a slow answer for a week that was left", async () => {
    let finish;
    api.listEvents.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await show();
    await userEvent.click(screen.getByLabelText("Next week"));
    await userEvent.click(screen.getByLabelText("Previous week"));
    await act(async () => finish([event({ title: "Stale" })]));
    expect(block("Physio")).toBeDefined();
    expect(block("Stale")).toBeUndefined();
  });

  it("shows a new event at once, and takes it back while keeping the form if saving fails", async () => {
    api.listEvents.mockResolvedValue([]);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.type(await screen.findByLabelText("Title"), "Lecture");
    let refuse;
    api.createEvent.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(block("Lecture")).toBeDefined();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await act(async () => refuse(fail()));
    expect(block("Lecture")).toBeUndefined();
    expect(within(dialog).getByText(/Server trouble/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Lecture");

    api.createEvent.mockResolvedValueOnce(event({ title: "Lecture" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(block("Lecture")).toBeDefined();
    const [[first], [second]] = api.createEvent.mock.calls;
    expect(second).toEqual(first);
    expect(first).toMatchObject({ title: "Lecture", start: at(9), end: at(10), all_day: false });
  });

  it("undoes an edit that fails", async () => {
    await show();
    await userEvent.click(block("Physio"));
    const title = await screen.findByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Dentist");
    api.updateEvent.mockRejectedValueOnce(fail());
    await userEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(await screen.findByText(/Server trouble/)).toBeInTheDocument();
    expect(block("Physio")).toBeDefined();
    expect(block("Dentist")).toBeUndefined();
    expect(api.updateEvent).toHaveBeenCalledWith("e1", { title: "Dentist", notes: null });
  });

  it("brings an event back when deleting fails", async () => {
    await show();
    let refuse;
    api.deleteEvent.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    await userEvent.click(screen.getByLabelText("Delete Physio"));
    expect(block("Physio")).toBeUndefined();
    await act(async () => refuse(fail()));
    expect(block("Physio")).toBeDefined();
    expect(screen.getByText("Couldn't delete the event")).toBeInTheDocument();
  });

  it("creates by dragging, up to midnight", async () => {
    api.listEvents.mockResolvedValue([]);
    await show();
    const column = document.querySelector(`[data-cal-day="${toPlainDate(today)}"]`);
    fireEvent.mouseDown(column, { clientY: 22 * 48 });
    fireEvent.mouseMove(window, { clientY: 24 * 48 });
    fireEvent.mouseUp(window);
    expect(await screen.findByLabelText("Start time")).toHaveValue("22:00");
    expect(screen.getByLabelText("End time")).toHaveValue("00:00");
    expect(screen.getByLabelText("End date")).toHaveValue(toPlainDate(addDays(today, 1)));
  });

  it("shows a load failure with a retry", async () => {
    api.listEvents.mockRejectedValueOnce(fail());
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(block("Physio")).toBeDefined());
  });
});

describe("other calendars", () => {
  const busy = event({ id: "e2", user: { id: "2", name: "Alex Cox" }, title: "Busy", editable: false });

  it("shows the squad's events with names, which can't be edited", async () => {
    await show();
    api.listEvents.mockResolvedValue([busy]);
    await userEvent.click(screen.getByText("Squad"));
    await waitFor(() => expect(block("Alex Cox: Busy")).toBeDefined());
    expect(api.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "squad" }));
    await userEvent.click(block("Alex Cox: Busy"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(/^Delete/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  });

  it("asks an athlete without a squad to pick one", async () => {
    await show({ squad: null });
    api.listEvents.mockClear();
    await userEvent.click(screen.getByText("Squad"));
    expect(await screen.findByText(/Pick a squad in your profile/)).toBeInTheDocument();
    expect(api.listEvents).not.toHaveBeenCalled();
  });

  it("lets a coach choose a squad or everyone", async () => {
    await show({ role: "coach", squad: null });
    await userEvent.click(screen.getByText("Squad"));
    await waitFor(() =>
      expect(api.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "all" }))
    );
    await userEvent.click(screen.getByRole("textbox", { name: "Choose a squad" }));
    await userEvent.click(await screen.findByRole("option", { name: "W3" }));
    expect(api.listEvents).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: "squad", squad: "W3" })
    );
  });

  it("keeps synced events read-only", async () => {
    api.listEvents.mockResolvedValue([event({ title: "Busy", source: "google", editable: false })]);
    await show();
    await userEvent.click(block("Busy"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(/^Delete/)).toBeNull();
  });
});

describe("importing", () => {
  const ics = (body) => `BEGIN:VCALENDAR\r\n${body}\r\nEND:VCALENDAR`;
  const single = ics("BEGIN:VEVENT\r\nUID:a\r\nDTSTART:20250310T090000Z\r\nDURATION:PT1H\r\nEND:VEVENT");

  async function paste(text) {
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Paste .ics" }));
    fireEvent.change(await screen.findByLabelText("Calendar text"), { target: { value: text } });
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
  }

  it("sends pasted events to the server and reloads", async () => {
    api.importEvents.mockResolvedValue({ imported: 1, updated: 0 });
    await paste(single);
    expect(await screen.findByText("1 event added, 0 updated.")).toBeInTheDocument();
    expect(api.importEvents.mock.calls[0][0]).toMatchObject([{ uid: "a", start: "2025-03-10T09:00:00.000Z" }]);
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });

  it("keeps the text when it can't be read", async () => {
    await paste("nonsense");
    expect(await screen.findByText("That isn't a valid .ics calendar.")).toBeInTheDocument();
    expect(screen.getByLabelText("Calendar text")).toHaveValue("nonsense");
    expect(api.importEvents).not.toHaveBeenCalled();
  });
});

describe("connections", () => {
  it("shows only providers the server has set up", async () => {
    api.listConnections.mockResolvedValue([
      google({ connected: false }),
      google({ provider: "outlook", configured: false, connected: false }),
    ]);
    await show();
    expect(await screen.findByRole("group", { name: "Google Calendar" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Outlook" })).toBeNull();
  });

  it("goes to the provider to connect Outlook", async () => {
    api.listConnections.mockResolvedValue([google({ provider: "outlook", connected: false })]);
    api.connectCalendar.mockResolvedValue({ connect_url: "https://login.example/x" });
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));
    expect(api.connectCalendar).toHaveBeenCalledWith("outlook");
    expect(goToSite).toHaveBeenCalledWith("https://login.example/x");
  });

  it("syncs, then shows the new state and events", async () => {
    api.listConnections.mockResolvedValue([google()]);
    api.syncCalendar.mockResolvedValue(google({ last_synced_at: "2025-03-05T12:00:00Z" }));
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Sync now" }));
    expect(await screen.findByText(/Last synced/)).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });

  it("offers to reconnect, with the reason", async () => {
    api.listConnections.mockResolvedValue([
      google({ connected: false, needs_reconnect: true, last_error: "Access was withdrawn" }),
    ]);
    await show();
    expect(await screen.findByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getByText("Access was withdrawn")).toBeInTheDocument();
  });

  it("disconnects only after confirmation", async () => {
    api.listConnections.mockResolvedValue([google()]);
    api.disconnectCalendar.mockResolvedValue(null);
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    const dialog = await screen.findByRole("dialog");
    expect(api.disconnectCalendar).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
    expect(api.disconnectCalendar).toHaveBeenCalledWith("google");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
