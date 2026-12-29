import { MantineProvider } from "@mantine/core";
import { Notifications, notifications } from "@mantine/notifications";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../api";
import { ApiError } from "../../../api/client";
import { toPlainDate } from "../../../lib/dates";
import { goToSite } from "../../../lib/navigation";
import { ProfileContext } from "../../../profileContext";
import MyWorkouts from "../MyWorkouts";
import TeamWorkouts from "../TeamWorkouts";

vi.mock("../../../api");
vi.mock("../../../lib/navigation");

const ME = { id: "1", name: "Sam Rower" };
const manual = (over) => ({
  id: "m1",
  user: ME,
  squad: "M1",
  date: "2025-03-01",
  sport: "Rowing",
  type: "Steady",
  duration: 60,
  intensity: "Low",
  distance: 5000,
  notes: null,
  source: "manual",
  activity_name: null,
  ...over,
});
const synced = (over) =>
  manual({
    id: "s1",
    date: "2025-03-02",
    sport: "OTHER",
    activity_name: "Yoga",
    type: null,
    intensity: null,
    distance: null,
    duration: 45,
    source: "whoop",
    ...over,
  });
const whoop = (over) => ({
  provider: "whoop",
  configured: true,
  connected: true,
  needs_reconnect: false,
  last_synced_at: "2025-03-05T12:00:00Z",
  last_error: null,
  shared: false,
  ...over,
});
const fail = (message = "Server trouble", status = 500) => new ApiError(message, status);

function deferred() {
  let settle;
  const promise = new Promise((resolve, reject) => (settle = { resolve, reject }));
  return { promise, ...settle };
}

async function show(page = <MyWorkouts />, { state = null, role = "athlete" } = {}) {
  const value = { profile: { ...ME, squad: "M1", role }, isCoach: role === "coach", status: "ready" };
  render(
    <MantineProvider env="test">
      <Notifications />
      <ProfileContext.Provider value={value}>
        <MemoryRouter initialEntries={[{ pathname: "/workouts", state }]}>
          {page}
        </MemoryRouter>
      </ProfileContext.Provider>
    </MantineProvider>
  );
  await waitFor(() => expect(api.listWorkouts).toHaveBeenCalled());
  await act(async () => {});
}

const panel = () => within(screen.getByRole("group", { name: "WHOOP" }));
const sharing = () => screen.getByRole("switch", { name: /Share my WHOOP workouts/ });
const removeButton = () => screen.queryByRole("button", { name: /^Remove Yoga workout/ });
const stat = (label) => screen.getByText(label).parentElement;

async function confirm(name) {
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name }));
}

beforeEach(() => {
  notifications.cleanQueue();
  notifications.clean();
  api.listWorkouts.mockReset().mockResolvedValue([synced(), manual()]);
  api.listFitnessConnections.mockReset().mockResolvedValue([whoop()]);
  api.listHiddenWorkouts.mockReset().mockResolvedValue([]);
  api.syncFitness.mockReset().mockResolvedValue(whoop());
  api.shareFitness.mockReset().mockImplementation(async (_, shared) => whoop({ shared }));
  api.hideWorkout.mockReset().mockResolvedValue(null);
  api.restoreWorkout.mockReset().mockResolvedValue(null);
});

describe("the panel", () => {
  it("isn't there when WHOOP is neither set up nor connected", async () => {
    api.listFitnessConnections.mockResolvedValue([whoop({ configured: false, connected: false })]);
    await show();
    expect(screen.queryByText("WHOOP", { selector: "p" })).toBeNull();
    expect(screen.queryByRole("group", { name: "WHOOP" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(api.syncFitness).not.toHaveBeenCalled();
  });

  it("connects", async () => {
    api.listFitnessConnections.mockResolvedValue([whoop({ connected: false })]);
    api.connectFitness.mockResolvedValue({ connect_url: "https://whoop.example/x" });
    await show();
    expect(screen.queryByRole("switch")).toBeNull();
    await userEvent.click(panel().getByRole("button", { name: "Connect" }));
    expect(goToSite).toHaveBeenCalledWith("https://whoop.example/x");
  });

  it("offers to reconnect, with the reason, and doesn't sync", async () => {
    api.listFitnessConnections.mockResolvedValue([
      whoop({ needs_reconnect: true, last_error: "Access was withdrawn" }),
    ]);
    await show();
    expect(panel().getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(panel().getByText("Access was withdrawn")).toBeInTheDocument();
    expect(api.syncFitness).not.toHaveBeenCalled();
  });

  it("shows saved workouts at once, and the new ones after the sync", async () => {
    const sync = deferred();
    api.syncFitness.mockReturnValueOnce(sync.promise);
    await show();
    expect(screen.getByText("Yoga")).toBeInTheDocument();
    expect(panel().getByText("Syncing…")).toBeInTheDocument();
    api.listWorkouts.mockResolvedValue([synced({ id: "s2", activity_name: "Boxing" })]);
    await act(async () => sync.resolve(whoop()));
    expect(screen.getByText("Boxing")).toBeInTheDocument();
    expect(screen.queryByText("Yoga")).toBeNull();
    expect(api.listWorkouts).toHaveBeenCalledTimes(2);
  });

  it("keeps the workouts on screen when reloading them fails", async () => {
    const sync = deferred();
    api.syncFitness.mockReturnValueOnce(sync.promise);
    await show();
    api.listWorkouts.mockRejectedValue(fail());
    await act(async () => sync.resolve(whoop()));
    expect(screen.getByText("Yoga")).toBeInTheDocument();
  });

  it("syncs again when the tab returns after 15 minutes", async () => {
    const start = Date.now();
    await show();
    const comeBack = async (minutes) => {
      vi.spyOn(Date, "now").mockReturnValue(start + minutes * 60_000);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
    };
    await comeBack(10);
    expect(api.syncFitness).toHaveBeenCalledTimes(1);
    await comeBack(17);
    expect(api.syncFitness).toHaveBeenCalledTimes(2);
  });

  it("disconnects only after confirmation, and reloads", async () => {
    api.disconnectFitness.mockResolvedValue(null);
    await show();
    await userEvent.click(panel().getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(/workouts will be removed from Blades/);
    expect(api.disconnectFitness).not.toHaveBeenCalled();
    api.listFitnessConnections.mockResolvedValue([whoop({ connected: false })]);
    api.listWorkouts.mockResolvedValue([manual()]);
    await confirm("Disconnect");
    expect(api.disconnectFitness).toHaveBeenCalledWith("whoop");
    await waitFor(() => expect(screen.queryByText("Yoga")).toBeNull());
    expect(panel().getByText("Not connected")).toBeInTheDocument();
  });
});

describe("sharing", () => {
  it("is off until the user turns it on, and explains itself", async () => {
    await show();
    expect(sharing()).not.toBeChecked();
    expect(panel().getByText(/date, sport or activity, duration and distance.*never shared.*any time/)).toBeInTheDocument();
    expect(api.shareFitness).not.toHaveBeenCalled();
    api.listFitnessConnections.mockResolvedValue([whoop({ shared: true })]);
    await userEvent.click(sharing());
    expect(api.shareFitness).toHaveBeenCalledWith("whoop", true);
    expect(sharing()).toBeChecked();
    api.listFitnessConnections.mockResolvedValue([whoop({ shared: false })]);
    await userEvent.click(sharing());
    expect(api.shareFitness).toHaveBeenLastCalledWith("whoop", false);
    expect(sharing()).not.toBeChecked();
  });

  it("is undone, with the reason, when saving fails", async () => {
    await show();
    const save = deferred();
    api.shareFitness.mockReturnValueOnce(save.promise);
    await userEvent.click(sharing());
    expect(sharing()).toBeChecked();
    api.listFitnessConnections.mockReturnValue(new Promise(() => {})); // a reload can't hide a missing undo
    await act(async () => save.reject(fail()));
    expect(sharing()).not.toBeChecked();
    expect(await screen.findByText("Server trouble")).toBeInTheDocument();
  });

  it("isn't shown wrongly by a sync that started before the change", async () => {
    const sync = deferred();
    api.syncFitness.mockReturnValueOnce(sync.promise);
    await show();
    api.listFitnessConnections.mockResolvedValue([whoop({ shared: true })]);
    await userEvent.click(sharing());
    await act(async () => sync.resolve(whoop({ shared: false })));
    expect(sharing()).toBeChecked();
  });

  it("is offered after connecting, and stays off without a yes", async () => {
    await show(<MyWorkouts />, { state: { connected: "whoop" } });
    await confirm("Keep them private");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.shareFitness).not.toHaveBeenCalled();
    expect(sharing()).not.toBeChecked();
  });

  it("is turned on from the offer, which doesn't come back when that fails", async () => {
    await show(<MyWorkouts />, { state: { connected: "whoop" } });
    api.shareFitness.mockRejectedValueOnce(fail());
    await confirm("Share them");
    expect(api.shareFitness).toHaveBeenCalledWith("whoop", true);
    expect(await screen.findByText("Server trouble")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sharing()).not.toBeChecked();
  });

  it("isn't offered to someone who already shares", async () => {
    api.listFitnessConnections.mockResolvedValue([whoop({ shared: true })]);
    api.syncFitness.mockResolvedValue(whoop({ shared: true }));
    await show(<MyWorkouts />, { state: { connected: "whoop" } });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("synced workouts", () => {
  it("have a label, and Remove instead of Delete; entered ones are unchanged", async () => {
    await show();
    const row = screen.getByText("Yoga").parentElement;
    expect(within(row).getByText("WHOOP")).toBeInTheDocument();
    expect(removeButton()).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Delete/)).toHaveLength(1);
    expect(within(screen.getByText("Rowing", { selector: "span" }).parentElement).queryByText("WHOOP")).toBeNull();
    expect(document.body).not.toHaveTextContent(/null|NaN|undefined/);
  });

  it("count in the totals, also without an intensity", async () => {
    const date = toPlainDate(new Date());
    api.listWorkouts.mockResolvedValue([synced({ date }), manual({ date })]);
    await show();
    expect(stat("Total Hours")).toHaveTextContent("1.75h");
    expect(stat("Total Hours this Week")).toHaveTextContent("1.75h");
    expect(stat("Total Distance")).toHaveTextContent("5.00 km");
    expect(stat("Total Workouts")).toHaveTextContent("2");
    expect(screen.getByText(/aren't in the intensity charts/)).toBeInTheDocument();
  });

  it("show in the team list and totals, without actions", async () => {
    api.listWorkouts.mockResolvedValue([synced({ user: { id: "2", name: "Alex Cox" } }), manual()]);
    await show(<TeamWorkouts />);
    expect(await screen.findByText("Yoga")).toBeInTheDocument();
    expect(screen.getAllByText("WHOOP")).toHaveLength(1);
    expect(screen.getByText("1.8h")).toBeInTheDocument();
    expect(screen.getByText("by Alex Cox")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.body).not.toHaveTextContent(/null|NaN|undefined/);
    expect(api.listFitnessConnections).not.toHaveBeenCalled();
  });

  it("hint at a possible duplicate, to the owner only, and remove nothing", async () => {
    api.listWorkouts.mockResolvedValue([synced({ sport: "Rowing", date: "2025-03-01" }), manual()]);
    await show();
    expect(screen.getAllByText(/^Possible duplicate/)).toHaveLength(2);
    expect(stat("Total Workouts")).toHaveTextContent("2");
    expect(api.hideWorkout).not.toHaveBeenCalled();
    expect(api.deleteWorkout).not.toHaveBeenCalled();
  });

  it("show no hint in the team list", async () => {
    api.listWorkouts.mockResolvedValue([synced({ sport: "Rowing", date: "2025-03-01" }), manual()]);
    await show(<TeamWorkouts />);
    expect(await screen.findByText("WHOOP")).toBeInTheDocument();
    expect(screen.queryByText(/duplicate/)).toBeNull();
  });
});

describe("removing a synced workout", () => {
  const hiddenYoga = { id: "s1", provider: "whoop", date: "2025-03-02", sport: "OTHER", activity_name: "Yoga", duration: 45 };

  it("asks first, then hides it at once, also while a sync comes in", async () => {
    await show();
    await userEvent.click(removeButton());
    expect(await screen.findByRole("dialog")).toHaveTextContent(/stays in WHOOP\. You can restore it/);
    expect(api.hideWorkout).not.toHaveBeenCalled();
    const hide = deferred();
    api.hideWorkout.mockReturnValueOnce(hide.promise);
    await confirm("Remove from Blades");
    expect(api.hideWorkout).toHaveBeenCalledWith("s1");
    expect(removeButton()).toBeNull();
    await userEvent.click(panel().getByRole("button", { name: "Sync now" }));
    expect(removeButton()).toBeNull();
    api.listHiddenWorkouts.mockResolvedValue([hiddenYoga]);
    await act(async () => hide.resolve(null));
    expect(removeButton()).toBeNull();
    expect(panel().getByRole("button", { name: /Hidden workouts \(1\)/ })).toBeInTheDocument();
  });

  it("brings it back when that fails", async () => {
    await show();
    await userEvent.click(removeButton());
    api.hideWorkout.mockRejectedValueOnce(fail());
    await confirm("Remove from Blades");
    expect(await screen.findByText("Server trouble")).toBeInTheDocument();
    expect(removeButton()).toBeInTheDocument();
  });

  it("reloads when it is no longer in WHOOP", async () => {
    await show();
    await userEvent.click(removeButton());
    api.hideWorkout.mockRejectedValueOnce(fail("Not found", 404));
    api.listWorkouts.mockResolvedValue([manual()]);
    await confirm("Remove from Blades");
    expect(await screen.findByText(/no longer in WHOOP/)).toBeInTheDocument();
    expect(removeButton()).toBeNull();
  });

  it("can be undone in the panel", async () => {
    api.listWorkouts.mockResolvedValue([manual()]);
    api.listHiddenWorkouts.mockResolvedValue([hiddenYoga]);
    await show();
    await userEvent.click(panel().getByRole("button", { name: /Hidden workouts/ }));
    expect(panel().getByRole("listitem")).toHaveTextContent("Yoga, Sun, Mar 2, 2025, 45 min");
    api.listWorkouts.mockResolvedValue([synced(), manual()]);
    api.listHiddenWorkouts.mockResolvedValue([]);
    await userEvent.click(panel().getByRole("button", { name: /^Restore Yoga/ }));
    expect(api.restoreWorkout).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(removeButton()).toBeInTheDocument());
    expect(screen.queryByText(/Hidden workouts \(/)).toBeNull();
  });
});
