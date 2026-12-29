import { MantineProvider } from "@mantine/core";
import { Notifications, notifications } from "@mantine/notifications";
import { cleanup, act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
// jsdom has no workers; readIcs.test.js covers the real one
vi.mock("../../lib/readIcs", async (original) => {
  const { parseIcs } = await import("../../lib/ics");
  return { ...(await original()), readIcs: async (text) => parseIcs(text) };
});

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
  api.listHiddenTimes.mockReset().mockResolvedValue([]);
  api.syncCalendar.mockReset().mockImplementation(async (provider) => google({ provider }));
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

  it("can't edit or delete synced events", async () => {
    api.listEvents.mockResolvedValue([event({ title: "Busy", source: "google", editable: false })]);
    await show();
    await userEvent.click(block("Busy"));
    expect(screen.queryByLabelText("Title")).toBeNull();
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
    expect(await screen.findByText(/^1 event added, 0 updated\. Events deleted from the file/)).toBeInTheDocument();
    expect(api.importEvents.mock.calls[0][0]).toMatchObject([{ uid: "a", start: "2025-03-10T09:00:00.000Z" }]);
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });

  it("says how far it got when a later part fails, and reloads", async () => {
    const many = Array.from(
      { length: 1001 },
      (_, i) => `BEGIN:VEVENT\r\nUID:${i}\r\nDTSTART:20250310T090000Z\r\nDURATION:PT1H\r\nEND:VEVENT`
    ).join("\r\n");
    api.importEvents
      .mockResolvedValueOnce({ imported: 1000, updated: 0 })
      .mockRejectedValueOnce(fail());
    await paste(ics(many));
    expect(
      await screen.findByText(/Only 1000 of 1001 events were imported.*Server trouble/)
    ).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2);
  });

  it("refuses a huge file", async () => {
    await show();
    const file = new File(["x"], "big.ics");
    Object.defineProperty(file, "size", { value: 6 * 1024 * 1024 });
    await userEvent.upload(document.querySelector('input[type="file"]'), file);
    expect(await screen.findByText(/larger than 5 MB/)).toBeInTheDocument();
    expect(api.importEvents).not.toHaveBeenCalled();
  });

  it("reloads the visible week when an import ends after moving on", async () => {
    let finish;
    api.importEvents.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await show();
    await userEvent.upload(document.querySelector('input[type="file"]'), new File([single], "a.ics"));
    await waitFor(() => expect(api.importEvents).toHaveBeenCalled());
    await userEvent.click(screen.getByLabelText("Next week"));
    const visible = api.listEvents.mock.lastCall;
    api.listEvents.mockClear();
    await act(async () => finish({ imported: 1, updated: 0 }));
    expect(api.listEvents.mock.calls).toEqual([visible]);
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
    expect(api.listEvents).toHaveBeenCalledTimes(3); // on opening, after the automatic sync, after this one
  });

  it("reloads what is visible when a sync ends after moving to another week and view", async () => {
    api.listConnections.mockResolvedValue([google()]);
    await show();
    let finish;
    api.syncCalendar.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(await screen.findByRole("button", { name: "Sync now" }));
    await userEvent.click(screen.getByLabelText("Next week"));
    await userEvent.click(screen.getByText("Squad"));
    const visible = api.listEvents.mock.lastCall;
    expect(visible[0]).toMatchObject({
      scope: "squad",
      from: toOffsetIso(addDays(startOfWeek(today), 7)),
    });
    api.listEvents.mockClear();
    await act(async () => finish(google({ last_synced_at: "2025-03-05T12:00:00Z" })));
    expect(api.listEvents.mock.calls).toEqual([visible]);
  });

  it("keeps the connection, and says why, when disconnecting fails", async () => {
    api.listConnections.mockResolvedValue([google()]);
    api.disconnectCalendar.mockRejectedValueOnce(fail());
    await show();
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Server trouble")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Disconnect" })).toBeEnabled();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2); // on opening and after the automatic sync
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

describe("automatic sync", () => {
  const outlook = (over) => google({ provider: "outlook", ...over });
  const synced = { last_synced_at: "2025-03-05T12:00:00Z" };
  const panel = (name) => within(screen.getByRole("group", { name }));
  const popups = () => document.querySelectorAll(".mantine-Notification-root");

  function deferred() {
    let settle;
    const promise = new Promise((resolve, reject) => (settle = { resolve, reject }));
    return { promise, ...settle };
  }

  async function becomeVisible(minutesLater) {
    vi.spyOn(Date, "now").mockReturnValue(today.getTime() + 60_000 + minutesLater * 60_000);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  it("shows saved events at once, then refreshes once after all syncs", async () => {
    api.listConnections.mockResolvedValue([google(), outlook()]);
    const [first, second] = [deferred(), deferred()];
    api.syncCalendar.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await show();
    expect(block("Physio")).toBeTruthy();
    expect(api.syncCalendar.mock.calls.map(([provider]) => provider)).toEqual(["google", "outlook"]);
    expect(panel("Outlook").getByText("Syncing…")).toBeInTheDocument();
    expect(panel("Outlook").getByRole("button", { name: "Sync now" })).toBeDisabled();
    await act(async () => first.resolve(google(synced)));
    expect(api.listEvents).toHaveBeenCalledTimes(1);
    await act(async () => second.resolve(outlook(synced)));
    expect(api.listEvents).toHaveBeenCalledTimes(2);
    expect(panel("Outlook").getByText(/Last synced Mar 5/)).toBeInTheDocument();
    expect(panel("Outlook").getByRole("button", { name: "Sync now" })).toBeEnabled();
  });

  it("leaves out calendars that are unconfigured, not connected or need reconnecting", async () => {
    api.listConnections.mockResolvedValue([google({ needs_reconnect: true }), outlook({ configured: false })]);
    await show();
    await becomeVisible(20);
    api.listConnections.mockResolvedValue([google({ connected: false })]);
    await becomeVisible(40);
    expect(api.listConnections).toHaveBeenCalledTimes(3);
    expect(api.syncCalendar).not.toHaveBeenCalled();
    expect(api.listEvents).toHaveBeenCalledTimes(1);
  });

  it("shows a failure in the panel only, and still refreshes for the other calendar", async () => {
    api.listConnections.mockResolvedValue([google(), outlook()]);
    api.syncCalendar.mockImplementation(async (provider) => {
      if (provider === "outlook") throw new ApiError("Outlook is too busy, try again later", 502);
      return google(synced);
    });
    await show();
    expect(panel("Outlook").getByText("Outlook is too busy, try again later")).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(2);
    expect(popups()).toHaveLength(0);
  });

  it("does not refresh when nothing was synced", async () => {
    api.listConnections.mockResolvedValue([google()]);
    api.syncCalendar.mockRejectedValue(fail());
    await show();
    expect(panel("Google Calendar").getByText("Server trouble")).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(1);
  });

  it("explains a missing administrator approval and offers to reconnect", async () => {
    const last_error = "Outlook access was not approved. Its IT administrator may have to approve Blades first";
    api.listConnections.mockResolvedValue([outlook()]);
    api.syncCalendar.mockResolvedValue(outlook({ needs_reconnect: true, last_error }));
    await show();
    expect(panel("Outlook").getByText(last_error)).toBeInTheDocument();
    expect(panel("Outlook").getByRole("button", { name: "Reconnect" })).toBeEnabled();
  });

  it("syncs again when the tab becomes visible, but only after 15 minutes", async () => {
    api.listConnections.mockResolvedValue([google()]);
    await show();
    await becomeVisible(5);
    expect(api.syncCalendar).toHaveBeenCalledTimes(1);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await becomeVisible(16);
    expect(api.syncCalendar).toHaveBeenCalledTimes(1);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await becomeVisible(16);
    expect(api.syncCalendar).toHaveBeenCalledTimes(2);
    await becomeVisible(20);
    expect(api.syncCalendar).toHaveBeenCalledTimes(2);
  });

  it("keeps an open calendar up to date, but not a hidden one", async () => {
    const setTimer = vi.spyOn(globalThis, "setInterval");
    const clearTimer = vi.spyOn(globalThis, "clearInterval");
    api.listConnections.mockResolvedValue([google()]);
    await show();
    const FIVE_MINUTES = 5 * 60_000;
    const index = setTimer.mock.calls.findIndex(([, delay]) => delay === FIVE_MINUTES);
    const tick = async (minutesLater) => {
      vi.spyOn(Date, "now").mockReturnValue(today.getTime() + 60_000 + minutesLater * 60_000);
      await act(async () => setTimer.mock.calls[index][0]());
    };
    const loads = () => api.listEvents.mock.calls.length;

    const atStart = loads();
    await tick(5);
    expect(loads()).toBe(atStart + 1);
    expect(api.syncCalendar).toHaveBeenCalledTimes(1);
    await tick(16);
    expect(api.syncCalendar).toHaveBeenCalledTimes(2);

    const beforeHiding = loads();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await tick(40);
    expect(loads()).toBe(beforeHiding);
    expect(api.syncCalendar).toHaveBeenCalledTimes(2);

    cleanup();
    expect(clearTimer).toHaveBeenCalledWith(setTimer.mock.results[index].value);
  });

  it("never overlaps a manual sync", async () => {
    api.listConnections.mockResolvedValue([google()]);
    await show();
    const manual = deferred();
    api.syncCalendar.mockReturnValueOnce(manual.promise);
    await userEvent.click(screen.getByRole("button", { name: "Sync now" }));
    await becomeVisible(20);
    expect(api.syncCalendar).toHaveBeenCalledTimes(2);
    await act(async () => manual.resolve(google(synced)));
    await becomeVisible(20);
    expect(api.syncCalendar).toHaveBeenCalledTimes(3);
  });

  it("does not bring back a calendar that was disconnected during the sync", async () => {
    api.listConnections.mockResolvedValueOnce([google()]).mockResolvedValue([google({ connected: false })]);
    const automatic = deferred();
    api.syncCalendar.mockReturnValueOnce(automatic.promise);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
    await act(async () => automatic.resolve(google(synced)));
    expect(screen.getByText("Not connected")).toBeInTheDocument();
  });

  it("goes on in the squad view", async () => {
    api.listConnections.mockResolvedValue([google()]);
    const automatic = deferred();
    api.syncCalendar.mockReturnValueOnce(automatic.promise);
    await show();
    await userEvent.click(screen.getByText("Squad"));
    await act(async () => automatic.resolve(google(synced)));
    expect(api.listEvents.mock.lastCall[0].scope).toBe("squad");
    expect(api.listEvents).toHaveBeenCalledTimes(3);
    await userEvent.click(screen.getByText("My calendar"));
    expect(api.syncCalendar).toHaveBeenCalledTimes(1);
  });
});

describe("hidden times", () => {
  const synced = (over) =>
    event({ id: "g1", title: "Busy", source: "google", editable: false, ...over });
  const hiddenTime = (over) => ({
    id: "h1",
    provider: "google",
    start: "2027-01-05T14:00:00Z",
    end: "2027-01-05T15:30:00Z",
    all_day: false,
    ...over,
  });
  const removeButton = () => screen.queryByRole("button", { name: /^Remove Busy/ });

  async function confirmRemoval() {
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove from Blades" }));
  }

  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
    api.listConnections.mockResolvedValue([google({ connected: true, configured: false })]);
    api.listEvents.mockResolvedValue([synced()]);
    api.hideTime.mockReset().mockResolvedValue(hiddenTime());
    api.restoreHiddenTime.mockReset().mockResolvedValue(null);
  });

  it("removes a synced event at once, after explaining what that does", async () => {
    await show();
    await userEvent.click(removeButton());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      /for you and your squad\. It stays in Google Calendar\. You can restore it under Hidden times/
    );
    expect(api.hideTime).not.toHaveBeenCalled();

    let finish;
    api.hideTime.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await confirmRemoval();
    expect(api.hideTime).toHaveBeenCalledWith({
      provider: "google",
      start: at(9),
      end: at(10),
      all_day: false,
    });
    expect(block("Busy")).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    api.listHiddenTimes.mockResolvedValue([hiddenTime()]);
    api.listEvents.mockResolvedValue([]);
    await act(async () => finish(hiddenTime()));
    expect(block("Busy")).toBeUndefined();
    expect(screen.getByRole("button", { name: /Hidden times \(1\)/ })).toBeInTheDocument();
  });

  it("shows what the API left of the calendar after a removal", async () => {
    await show();
    await userEvent.click(removeButton());
    // Meanwhile the event got longer in Google Calendar, so only its first hour is hidden.
    api.listEvents.mockResolvedValue([synced({ id: "rest", start: at(10), end: at(12) })]);
    await confirmRemoval();
    await waitFor(() => expect(block("Busy")).toHaveTextContent(/10:00.*12:00/));
  });

  it("asks when the block in the week is clicked, and does nothing when cancelled", async () => {
    await show();
    await userEvent.click(block("Busy"));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.hideTime).not.toHaveBeenCalled();
    expect(block("Busy")).toBeDefined();
  });

  it("sends plain dates for an all-day event of Outlook", async () => {
    const day = toPlainDate(today);
    const end = toPlainDate(addDays(today, 1));
    api.listEvents.mockResolvedValue([synced({ source: "outlook", all_day: true, start: day, end })]);
    await show();
    await userEvent.click(removeButton());
    expect(await screen.findByRole("dialog")).toHaveTextContent(/all day.*stays in Outlook/);
    await confirmRemoval();
    expect(api.hideTime).toHaveBeenCalledWith({ provider: "outlook", start: day, end, all_day: true });
  });

  it("brings the event back, and says why, when removing fails", async () => {
    await show();
    await userEvent.click(removeButton());
    api.hideTime.mockRejectedValueOnce(fail());
    await confirmRemoval();
    expect(await screen.findByText("Couldn't remove that time")).toBeInTheDocument();
    expect(screen.getByText("Server trouble")).toBeInTheDocument();
    expect(block("Busy")).toBeDefined();
  });

  it("doesn't flash back, or hide another event, when a sync gives new ids midway", async () => {
    await show();
    await userEvent.click(removeButton());
    let finish;
    api.hideTime.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await confirmRemoval();
    api.listEvents.mockResolvedValue([
      synced({ id: "g2" }),
      synced({ id: "g1", start: at(15), end: at(16) }),
      synced({ id: "o1", source: "outlook", start: at(9), end: at(10) }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    const shown = () => [...document.querySelectorAll(".cal-ev")].map((el) => el.textContent);
    const others = [expect.stringContaining("09:00 AM"), expect.stringContaining("03:00 PM")];
    await waitFor(() => expect(shown()).toEqual(others));
    api.listEvents.mockReturnValue(new Promise(() => {})); // the reload afterwards is still running
    await act(async () => finish(hiddenTime()));
    expect(shown()).toEqual(others);
  });

  it("shows the API's reason for a 409", async () => {
    await show();
    await userEvent.click(removeButton());
    api.hideTime.mockRejectedValueOnce(new ApiError("You can hide at most 1000 times", 409));
    await confirmRemoval();
    expect(await screen.findByText("You can hide at most 1000 times")).toBeInTheDocument();
    expect(block("Busy")).toBeDefined();
  });

  it("reloads when the event had already changed", async () => {
    await show();
    await userEvent.click(removeButton());
    api.hideTime.mockRejectedValueOnce(new ApiError("Not found", 404));
    api.listEvents.mockClear().mockResolvedValue([synced({ start: at(13), end: at(14) })]);
    await confirmRemoval();
    expect(await screen.findByText(/already changed in Google Calendar/)).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledTimes(1);
    expect(block("Busy")).toHaveTextContent("01:00 PM");
  });

  it("keeps the rest of a block that takes over the id of the removed part", async () => {
    await show();
    await userEvent.click(removeButton());
    let finish;
    api.hideTime.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await confirmRemoval();
    api.listEvents.mockResolvedValue([synced({ start: at(11), end: at(12) })]);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(block("Busy")).toHaveTextContent("11:00 AM"));
    await act(async () => finish(hiddenTime()));
    expect(block("Busy")).toHaveTextContent("11:00 AM");
  });

  it("is offered in the squad view for one's own synced events only", async () => {
    await show();
    const user = { id: "2", name: "Alex Cox" };
    api.listEvents.mockResolvedValue([
      synced({ id: "g2", user, start: at(12), end: at(13) }),
      event({ id: "m1" }),
      event({ id: "i1", title: "Lecture", source: "import" }),
    ]);
    await userEvent.click(screen.getByText("Squad"));
    await waitFor(() => expect(block("Alex Cox: Busy")).toBeDefined());
    await userEvent.click(block("Alex Cox: Busy"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /from Blades/ })).toBeNull();
    expect(screen.getByLabelText("Delete Physio")).toHaveAttribute("title", "Delete permanently");
    expect(screen.getByLabelText("Delete Lecture")).toBeInTheDocument();

    api.listEvents.mockResolvedValue([synced()]);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(removeButton()).toBeInTheDocument());
  });

  it("takes no space without hidden times", async () => {
    await show();
    expect(screen.getByRole("group", { name: "Google Calendar" })).toBeInTheDocument();
    expect(screen.queryByText(/Hidden times/)).toBeNull();
  });

  it("lists them per calendar, and restores one", async () => {
    api.listConnections.mockResolvedValue([google(), google({ provider: "outlook" })]);
    api.listHiddenTimes.mockResolvedValue([
      hiddenTime(),
      hiddenTime({ id: "h2", all_day: true, start: "2027-01-06", end: "2027-01-08" }),
      hiddenTime({ id: "h3", provider: "outlook" }),
    ]);
    await show();
    const panel = within(screen.getByRole("group", { name: "Google Calendar" }));
    await userEvent.click(panel.getByRole("button", { name: /Hidden times \(2\)/ }));
    const items = panel.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Tue, Jan 5, 2027, 09:00 AM – 10:30 AM");
    expect(items[1]).toHaveTextContent("Wed, Jan 6, 2027 – Thu, Jan 7, 2027, all day");

    api.listHiddenTimes.mockResolvedValue([hiddenTime({ id: "h3", provider: "outlook" })]);
    api.listEvents.mockClear();
    await userEvent.click(within(items[0]).getByRole("button", { name: /^Restore/ }));
    expect(api.restoreHiddenTime).toHaveBeenCalledWith("h1");
    expect(api.listEvents).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(panel.queryByText(/Hidden times/)).toBeNull());
  });

  it("keeps a time in the list when restoring fails, but not when it is already gone", async () => {
    api.listHiddenTimes.mockResolvedValue([hiddenTime()]);
    await show();
    await userEvent.click(screen.getByRole("button", { name: /Hidden times/ }));
    api.restoreHiddenTime.mockRejectedValueOnce(fail());
    await userEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    expect(await screen.findByText("Couldn't restore that time")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Restore/ })).toBeEnabled();

    api.restoreHiddenTime.mockRejectedValueOnce(new ApiError("Not found", 404));
    api.listHiddenTimes.mockResolvedValue([]);
    await userEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    await waitFor(() => expect(screen.queryByText(/Hidden times \(/)).toBeNull());
  });

  it("offers a retry when the list can't be loaded", async () => {
    api.listHiddenTimes.mockRejectedValueOnce(fail());
    await show();
    expect(screen.getByText(/Couldn't load your hidden times/)).toBeInTheDocument();
    api.listHiddenTimes.mockResolvedValue([hiddenTime()]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Hidden times \(1\)/ })).toBeInTheDocument();
  });

  it("shows a connected calendar the server can't sync, without offering to", async () => {
    await show();
    const panel = within(screen.getByRole("group", { name: "Google Calendar" }));
    expect(panel.getByText(/can't be synced at the moment/)).toBeInTheDocument();
    expect(panel.queryByRole("button", { name: /Sync now|onnect$/ })).toHaveTextContent("Disconnect");
  });

  it("warns that disconnecting forgets them, and then reloads the list", async () => {
    api.disconnectCalendar.mockResolvedValue(null);
    api.listHiddenTimes.mockResolvedValue([hiddenTime()]);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/hidden times are forgotten too/);
    api.listHiddenTimes.mockResolvedValue([]);
    api.listConnections.mockResolvedValue([google({ connected: false })]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(screen.getByText("Not connected")).toBeInTheDocument());
    expect(screen.queryByText(/Hidden times \(/)).toBeNull();
  });
});
