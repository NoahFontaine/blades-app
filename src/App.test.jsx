import { StrictMode } from "react";
import { MantineProvider } from "@mantine/core";
import { Notifications, notifications } from "@mantine/notifications";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as firebaseAuth from "firebase/auth";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ApiError } from "./api/client";
import * as api from "./api";
import { captureProviderCallback } from "./lib/providerCallback";

const fake = vi.hoisted(() => ({ auth: { currentUser: null }, listeners: new Set() }));

vi.mock("./lib/firebase", () => ({ auth: fake.auth }));
vi.mock("./api");
vi.mock("firebase/auth", () => {
  class GoogleAuthProvider {
    providerId = "google.com";
  }
  return {
    GoogleAuthProvider,
    onAuthStateChanged: (_auth, listener) => {
      fake.listeners.add(listener);
      return () => fake.listeners.delete(listener);
    },
    getRedirectResult: vi.fn(),
    browserLocalPersistence: "local",
    browserSessionPersistence: "session",
    setPersistence: vi.fn(),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    sendEmailVerification: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    updateProfile: vi.fn(),
    signOut: vi.fn(),
  };
});

const fbUser = (over) => ({
  uid: "u1",
  displayName: "Sam Rower",
  email: "sam@example.com",
  emailVerified: true,
  photoURL: null,
  getIdToken: vi.fn(async () => "token"),
  getIdTokenResult: vi.fn(async () => ({ claims: { email_verified: true } })),
  reload: vi.fn(async () => {}),
  ...over,
});
const profile = (over) => ({
  id: "1",
  name: "Sam Rower",
  email: "sam@example.com",
  email_verified: true,
  squad: "M1",
  role: "athlete",
  member: true,
  photo_url: null,
  ...over,
});
const workout = (over) => ({
  id: "w1",
  user: { id: "1", name: "Sam Rower" },
  squad: "M1",
  date: "2025-03-01",
  sport: "Rowing",
  type: "Steady",
  duration: 60,
  intensity: "Low",
  distance: 5000,
  notes: null,
  ...over,
});
const code = (name) => Object.assign(new Error(name), { code: `auth/${name}` });

function emit(user) {
  fake.auth.currentUser = user;
  act(() => fake.listeners.forEach((listener) => listener(user)));
}

function open(path) {
  window.history.pushState({}, "", path);
  captureProviderCallback(); // main.jsx does this
  render(
    <StrictMode>
      <MantineProvider env="test">
        <Notifications />
        <App />
      </MantineProvider>
    </StrictMode>
  );
}

// Loading these for the first time can take longer than a test waits, on a busy computer.
beforeAll(
  () =>
    Promise.all([
      import("./pages/Workouts.jsx"),
      import("./pages/Crew.jsx"),
      import("./pages/components/TeamWorkouts"),
    ]),
  60_000
);

beforeEach(() => {
  notifications.cleanQueue(); // they are shared by the whole page, so also by all tests
  notifications.clean();
  fake.auth.currentUser = null;
  sessionStorage.clear();
  firebaseAuth.getRedirectResult.mockResolvedValue(null);
  firebaseAuth.setPersistence.mockResolvedValue();
  firebaseAuth.updateProfile.mockResolvedValue();
  firebaseAuth.sendEmailVerification.mockResolvedValue();
  api.putMe.mockResolvedValue(profile());
  api.listWorkouts.mockResolvedValue([]);
  api.listEvents.mockResolvedValue([]);
  api.listConnections.mockResolvedValue([]);
  api.listFitnessConnections.mockResolvedValue([]);
  api.listHiddenWorkouts.mockResolvedValue([]);
  api.getInvite.mockResolvedValue({ code: "ABCDE-FGHJK" });
});

describe("login gating", () => {
  it("shows a loader until Firebase is ready, then sends signed-out users to /signin", async () => {
    open("/workouts");
    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
    emit(null);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/signin");
    expect(api.putMe).not.toHaveBeenCalled();
  });

  it("sends a signed-in user from /signin to /home and greets them", async () => {
    open("/signin");
    emit(fbUser());
    expect(await screen.findByText(/Welcome, Sam\./)).toBeInTheDocument();
    expect(window.location.pathname).toBe("/home");
    // Once, even in StrictMode, and without a name that could overwrite an edited one.
    expect(api.putMe.mock.calls).toEqual([[{}]]);
  });

  it("loads no page data until PUT /me has finished", async () => {
    let finish;
    api.putMe.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open("/workouts");
    emit(fbUser());
    await waitFor(() => expect(api.putMe).toHaveBeenCalled());
    expect(api.listWorkouts).not.toHaveBeenCalled();
    await act(async () => finish(profile()));
    await waitFor(() => expect(api.listWorkouts).toHaveBeenCalledWith({ scope: "me", limit: 1000 }));
  });

  it("offers a retry when the API is unreachable", async () => {
    api.putMe.mockRejectedValueOnce(new ApiError("Can't reach the Blades server."));
    open("/home");
    emit(fbUser());
    expect(await screen.findByText("Can't reach the Blades server.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Welcome, Sam/)).toBeInTheDocument();
  });

  it("ignores a profile that arrives after switching account", async () => {
    let finishFirst;
    api.putMe.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
    open("/home");
    emit(fbUser());
    await waitFor(() => expect(api.putMe).toHaveBeenCalledTimes(1));
    api.putMe.mockResolvedValueOnce(profile({ id: "2", name: "Alex Cox" }));
    emit(fbUser({ uid: "u2" }));
    expect(await screen.findByText(/Welcome, Alex/)).toBeInTheDocument();
    await act(async () => finishFirst(profile()));
    expect(screen.getByText(/Welcome, Alex/)).toBeInTheDocument();
  });
});

describe("a verification the cached token doesn't know about", () => {
  const stale = (over) =>
    fbUser({ getIdTokenResult: vi.fn(async () => ({ claims: { email_verified: false } })), ...over });

  it("refreshes the token before the profile is requested", async () => {
    const user = stale();
    open("/home");
    emit(user);
    await screen.findByText(/Welcome, Sam/);
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    expect(user.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(
      api.putMe.mock.invocationCallOrder[0]
    );
  });

  it("still lets the user in when that refresh fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    open("/home");
    emit(stale({ getIdToken: vi.fn().mockRejectedValue(code("network-request-failed")) }));
    expect(await screen.findByText(/Welcome, Sam/)).toBeInTheDocument();
  });

  it("doesn't bring back a user who signed out during the refresh", async () => {
    let finish;
    open("/home");
    emit(stale({ getIdToken: vi.fn(() => new Promise((resolve) => (finish = resolve))) }));
    await waitFor(() => expect(finish).toBeDefined());
    emit(null);
    await act(async () => finish("token"));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(api.putMe).not.toHaveBeenCalled();
  });
});

describe("signing in", () => {
  async function openSignIn() {
    open("/signin");
    emit(null);
    await screen.findByRole("heading", { name: "Sign in" });
  }

  it("offers Google and email, not Microsoft", async () => {
    await openSignIn();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).toBeInTheDocument();
    expect(screen.queryByText(/Microsoft/)).toBeNull();
  });

  it("doesn't redirect when the popup is closed", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue(code("popup-closed-by-user"));
    await openSignIn();
    await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText(/window was closed/)).toBeInTheDocument();
    expect(firebaseAuth.signInWithRedirect).not.toHaveBeenCalled();
  });

  it("redirects when the popup is blocked", async () => {
    firebaseAuth.signInWithPopup.mockRejectedValue(code("popup-blocked"));
    await openSignIn();
    await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(firebaseAuth.signInWithRedirect).toHaveBeenCalledTimes(1));
  });

  it("shows an error that comes back from a redirect", async () => {
    sessionStorage.setItem("blades_redirect_provider", "Google");
    firebaseAuth.getRedirectResult.mockRejectedValueOnce(
      code("account-exists-with-different-credential")
    );
    await openSignIn();
    expect(await screen.findByText(/Sign in with email and password instead/)).toBeInTheDocument();
  });

  it("explains a redirect whose result was lost", async () => {
    sessionStorage.setItem("blades_redirect_provider", "Google");
    await openSignIn();
    expect(await screen.findByText(/Sign-in didn't complete/)).toBeInTheDocument();
  });

  it.each([
    [true, "local"],
    [false, "session"],
  ])("Remember me = %s keeps the sign-in in %s storage", async (remember, storage) => {
    await openSignIn();
    if (!remember) await userEvent.click(screen.getByLabelText("Remember me"));
    await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(firebaseAuth.setPersistence).toHaveBeenLastCalledWith(fake.auth, storage);
    expect(firebaseAuth.setPersistence.mock.invocationCallOrder[0]).toBeLessThan(
      firebaseAuth.signInWithPopup.mock.invocationCallOrder[0]
    );
  });

  it("applies Remember me again after a redirect", async () => {
    sessionStorage.setItem("blades_redirect_provider", "Google");
    sessionStorage.setItem("blades_redirect_forget", "1");
    firebaseAuth.getRedirectResult.mockResolvedValueOnce({ user: fbUser() });
    open("/signin");
    await waitFor(() =>
      expect(firebaseAuth.setPersistence).toHaveBeenCalledWith(fake.auth, "session")
    );
  });

  it("shows the mapped message for a bad password", async () => {
    firebaseAuth.signInWithEmailAndPassword.mockRejectedValue(code("invalid-credential"));
    await openSignIn();
    await userEvent.type(screen.getByLabelText(/Email/), "sam@example.com");
    await userEvent.type(screen.getByLabelText(/^Password/), "wrong-one");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
  });

  it("saves the name and sends a verification email on sign-up", async () => {
    const created = fbUser({ displayName: null, emailVerified: false });
    firebaseAuth.createUserWithEmailAndPassword.mockImplementation(async () => {
      emit(created); // Firebase announces the user before the name is saved
      return { user: created };
    });
    await openSignIn();
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));
    await userEvent.type(screen.getByLabelText(/Full name/), "Sam Rower");
    await userEvent.type(screen.getByLabelText(/Email/), "sam@example.com");
    await userEvent.type(screen.getByLabelText(/^Password/), "secret-pw");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText(/Welcome, Sam/)).toBeInTheDocument();
    expect(firebaseAuth.updateProfile).toHaveBeenCalledWith(created, { displayName: "Sam Rower" });
    expect(firebaseAuth.sendEmailVerification).toHaveBeenCalledWith(created);
    expect(api.putMe.mock.calls).toEqual([[{ name: "Sam Rower" }]]);
  });
});

describe("workouts", () => {
  async function openWorkouts(me = profile()) {
    api.putMe.mockResolvedValue(me);
    open("/workouts");
    emit(fbUser());
    await screen.findByRole("tab", { name: "My Workouts" });
  }

  it("shows a load failure and recovers", async () => {
    api.listWorkouts.mockRejectedValue(new ApiError("Database is down", 500));
    await openWorkouts();
    expect(await screen.findByText("Database is down")).toBeInTheDocument();
    api.listWorkouts.mockResolvedValue([workout()]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(/Delete Rowing workout/)).toBeInTheDocument();
  });

  it("deletes only after confirmation, and keeps the workout if that fails", async () => {
    api.listWorkouts.mockResolvedValue([workout()]);
    await openWorkouts();
    await userEvent.click(await screen.findByLabelText(/Delete Rowing workout/));
    expect(api.deleteWorkout).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");

    api.deleteWorkout.mockRejectedValueOnce(new ApiError("Server trouble", 500));
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Server trouble")).toBeInTheDocument();
    expect(screen.getByLabelText(/Delete Rowing workout/)).toBeInTheDocument();

    api.deleteWorkout.mockResolvedValueOnce(null);
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByLabelText(/Delete Rowing workout/)).toBeNull());
    expect(api.deleteWorkout).toHaveBeenLastCalledWith("w1");
  });

  async function fillForm({ hours, minutes, distance, date = "2025-03-09" }) {
    await userEvent.click(await screen.findByRole("button", { name: "New Workout" }));
    const dialog = await screen.findByRole("dialog");
    const pick = async (label, option) => {
      await userEvent.click(within(dialog).getByRole("textbox", { name: label }));
      await userEvent.click(await screen.findByRole("option", { name: option }));
    };
    await pick("Sport", "Rowing");
    await pick("Workout Type", "Steady");
    await userEvent.click(within(dialog).getByRole("button", { name: "Medium" }));
    if (distance) await userEvent.type(within(dialog).getByLabelText("Distance (m)"), distance);
    const [hh, mm] = within(dialog).getAllByRole("spinbutton");
    await userEvent.type(hh, hours);
    await userEvent.type(mm, minutes);
    if (date) {
      await userEvent.clear(within(dialog).getByLabelText("Date"));
      await userEvent.type(within(dialog).getByLabelText("Date"), `${date}{Enter}`);
    }
    return dialog;
  }

  it("sends plain values, and the same client_id when a save is retried", async () => {
    await openWorkouts();
    const dialog = await fillForm({ hours: "01", minutes: "15", distance: "5000" });
    const save = within(dialog).getByRole("button", { name: "Save" });

    api.createWorkout.mockRejectedValueOnce(new ApiError("Lost the connection"));
    await userEvent.click(save);
    expect(await within(dialog).findByText(/Lost the connection/)).toBeInTheDocument();

    api.createWorkout.mockResolvedValueOnce(workout({ date: "2025-03-09" }));
    await userEvent.click(save);
    expect(await screen.findByLabelText(/Delete Rowing workout/)).toBeInTheDocument();

    const [[first], [second]] = api.createWorkout.mock.calls;
    expect(second).toEqual({
      date: "2025-03-09",
      sport: "Rowing",
      type: "Steady",
      duration: 75,
      intensity: "Medium",
      distance: 5000,
      notes: null,
      client_id: first.client_id,
    });
    expect(first.client_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  describe("the date of a new workout", () => {
    const setClock = (time) => vi.setSystemTime(new Date(time));
    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
    afterEach(() => vi.useRealTimers());

    const openForm = async () => {
      await userEvent.click(await screen.findByRole("button", { name: "New Workout" }));
      return within(await screen.findByRole("dialog")).getByLabelText("Date");
    };
    const closeForm = async () => {
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };

    it.each([
      ["America/Los_Angeles", "2025-03-10T06:59:00Z", "2025-03-09"],
      ["America/Los_Angeles", "2025-03-10T07:01:00Z", "2025-03-10"],
      ["Pacific/Auckland", "2025-03-09T10:59:00Z", "2025-03-09"],
      ["Pacific/Auckland", "2025-03-09T11:01:00Z", "2025-03-10"],
    ])("is today in %s at %s", async (zone, time, expected) => {
      vi.stubEnv("TZ", zone);
      setClock(time);
      await openWorkouts();
      expect(await openForm()).toHaveValue(expected);
    });

    it("moves on overnight, unless the user picked or cleared it", async () => {
      vi.stubEnv("TZ", "America/New_York");
      setClock("2025-03-10T22:00:00-04:00");
      await openWorkouts();
      expect(await openForm()).toHaveValue("2025-03-10");
      await closeForm();
      setClock("2025-03-11T08:00:00-04:00");
      let input = await openForm();
      expect(input).toHaveValue("2025-03-11");

      await userEvent.clear(input);
      await userEvent.type(input, "2025-03-08{Enter}");
      await closeForm();
      setClock("2025-03-12T08:00:00-04:00");
      input = await openForm();
      expect(input).toHaveValue("2025-03-08");

      await userEvent.clear(input);
      await closeForm();
      expect(await openForm()).toHaveValue("");
    });

    it("retries the same workout the next day, then starts at today again", async () => {
      vi.stubEnv("TZ", "America/New_York");
      setClock("2025-03-10T22:00:00-04:00");
      await openWorkouts();
      const dialog = await fillForm({ hours: "01", minutes: "00", date: null });
      api.createWorkout.mockRejectedValueOnce(new ApiError("Lost the connection"));
      await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
      await within(dialog).findByText(/Lost the connection/);
      await closeForm();

      setClock("2025-03-11T08:00:00-04:00");
      expect(await openForm()).toHaveValue("2025-03-10");
      api.createWorkout.mockResolvedValueOnce(workout());
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      const [[first], [second]] = api.createWorkout.mock.calls;
      expect(first.date).toBe("2025-03-10");
      expect(second).toEqual(first);
      expect(await openForm()).toHaveValue("2025-03-11");
    });
  });

  it("can't close the form while it is saving", async () => {
    await openWorkouts();
    const dialog = await fillForm({ hours: "00", minutes: "30" });
    let finish;
    api.createWorkout.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await userEvent.keyboard("{Escape}");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(api.createWorkout.mock.calls[0][0]).toMatchObject({ duration: 30, distance: null });
    await act(async () => finish(workout()));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["an athlete's squad", profile(), "squad"],
    ["everyone for a coach", profile({ role: "coach", squad: null }), "all"],
  ])("team view asks for %s", async (_name, me, scope) => {
    await openWorkouts(me);
    await userEvent.click(screen.getByRole("tab", { name: "Team Workouts" }));
    await waitFor(() => expect(api.listWorkouts).toHaveBeenCalledWith({ scope, limit: 1000 }));
  });

  it("shows the team's stats above the workout list", async () => {
    api.listWorkouts.mockResolvedValue([workout()]);
    await openWorkouts(profile());
    await userEvent.click(screen.getByRole("tab", { name: "Team Workouts" }));
    const stats = await screen.findByRole("heading", { name: "Team Stats" });
    const list = screen.getByRole("heading", { name: "Team Workouts" });
    expect(stats.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("asks an athlete without a squad to pick one", async () => {
    await openWorkouts(profile({ squad: null }));
    await userEvent.click(screen.getByRole("tab", { name: "Team Workouts" }));
    expect(await screen.findByText(/Pick a squad in your profile/)).toBeInTheDocument();
    expect(api.listWorkouts).not.toHaveBeenCalledWith(expect.objectContaining({ scope: "squad" }));
  });
});

describe("squad and role", () => {
  async function openMenu(me) {
    api.putMe.mockResolvedValue(me);
    open("/workouts");
    emit(fbUser());
    await userEvent.click(await screen.findByLabelText("Account menu"));
  }

  it("saves the squad and has no Coach choice", async () => {
    api.patchMe.mockResolvedValue(profile({ squad: "W2" }));
    await openMenu(profile());
    expect(screen.queryByText("Manage members")).toBeNull();
    await userEvent.click(await screen.findByText("Profile"));
    const squads = await screen.findByRole("group", { name: "Squad" });
    expect(within(squads).queryByText("Coach")).toBeNull();
    await userEvent.click(within(squads).getByRole("button", { name: "W2" }));
    expect(api.patchMe).toHaveBeenCalledWith({ squad: "W2" });
    await waitFor(() =>
      expect(within(squads).getByRole("button", { name: "W2" })).toHaveAttribute("aria-pressed", "true")
    );
  });

  it("changes the name", async () => {
    api.patchMe.mockResolvedValue(profile({ name: "Samira Rower" }));
    await openMenu(profile());
    await userEvent.click(await screen.findByText("Profile"));
    await userEvent.click(await screen.findByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input).toHaveAttribute("maxlength", "100");
    await userEvent.clear(input);
    await userEvent.type(input, " Samira Rower {Enter}");
    expect(await screen.findByText("Samira Rower")).toBeInTheDocument();
    expect(api.patchMe).toHaveBeenCalledWith({ name: "Samira Rower" });
  });

  describe("email verification", () => {
    async function openUnverified(user) {
      api.putMe.mockResolvedValueOnce(profile({ email_verified: false }));
      open("/workouts");
      emit(user);
      await userEvent.click(await screen.findByLabelText("Account menu"));
      await userEvent.click(await screen.findByText("Profile"));
      return screen.findByRole("button", { name: "I've verified it" });
    }

    it("sends the email again", async () => {
      const user = fbUser({ emailVerified: false });
      await openUnverified(user);
      await userEvent.click(screen.getByRole("button", { name: "Send email again" }));
      expect(await screen.findByText(/Verification email sent to sam@example.com/)).toBeInTheDocument();
      expect(firebaseAuth.sendEmailVerification).toHaveBeenCalledWith(user);

      firebaseAuth.sendEmailVerification.mockRejectedValueOnce(code("too-many-requests"));
      await userEvent.click(screen.getByRole("button", { name: "Send email again" }));
      expect(await screen.findByText(/Too many attempts/)).toBeInTheDocument();
    });

    it("picks up a verification, and a new coach role with it", async () => {
      const user = fbUser({ emailVerified: false });
      user.reload.mockImplementation(async () => (user.emailVerified = true));
      const button = await openUnverified(user);
      api.putMe.mockResolvedValueOnce(profile({ role: "coach" }));
      await userEvent.click(button);
      expect(await screen.findByText("Email verified.")).toBeInTheDocument();
      expect(user.getIdToken).toHaveBeenCalledWith(true);
      expect(screen.getByText("Coach")).toBeInTheDocument();
      expect(screen.queryByText("Email not verified")).toBeNull();
    });

    it("says so when it isn't verified yet", async () => {
      await userEvent.click(await openUnverified(fbUser({ emailVerified: false })));
      expect(await screen.findByText("Not verified yet")).toBeInTheDocument();
      expect(api.putMe).toHaveBeenCalledTimes(1);
    });

    it("doesn't claim success, or lose the page, when the profile refresh fails", async () => {
      const user = fbUser({ emailVerified: false });
      user.reload.mockImplementation(async () => (user.emailVerified = true));
      const button = await openUnverified(user);
      api.putMe.mockRejectedValueOnce(new ApiError("Server is asleep"));
      await userEvent.click(button);
      expect(await screen.findByText("Server is asleep")).toBeInTheDocument();
      expect(screen.queryByText("Email verified.")).toBeNull();
      expect(screen.getByRole("button", { name: "I've verified it" })).toBeEnabled();
    });
  });

  it("warns a coach before promoting someone unverified", async () => {
    const me = profile({ role: "coach" });
    const other = profile({ id: "2", name: "Alex Cox", email: "alex@example.com", email_verified: false });
    api.listUsers.mockResolvedValue([me, other]);
    api.setUserRole.mockResolvedValue({ ...other, role: "coach" });
    await openMenu(me);
    await userEvent.click(await screen.findByText("Manage members"));
    expect(await screen.findByText("Not verified")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Make coach" }));
    expect(await screen.findByText(/Nobody has confirmed that alex@example.com/)).toBeInTheDocument();
    expect(api.setUserRole).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Make coach anyway" }));
    expect(await screen.findByRole("button", { name: "Remove coach" })).toBeInTheDocument();
  });

  it("lets a coach promote a verified member but not change themselves", async () => {
    const me = profile({ role: "coach" });
    const other = profile({ id: "2", name: "Alex Cox" });
    api.listUsers.mockResolvedValue([me, other]);
    api.setUserRole.mockResolvedValue({ ...other, role: "coach" });
    await openMenu(me);
    await userEvent.click(await screen.findByText("Manage members"));
    await userEvent.click(await screen.findByRole("button", { name: "Make coach" }));
    expect(api.setUserRole).toHaveBeenCalledWith("2", "coach");
    expect(await screen.findByRole("button", { name: "Remove coach" })).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
  });
});

describe("calendar callback", () => {
  const CALLBACK = "/calendar/callback/google?code=the-code&state=the-state";
  const connected = { provider: "google", configured: true, connected: true };

  it("completes exactly once and leaves nothing in the address bar", async () => {
    api.completeCalendar.mockResolvedValue(connected);
    open(CALLBACK);
    expect(window.location.search).toBe("");
    emit(fbUser());
    expect(await screen.findByText("Google Calendar is connected.")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/crew");
    expect(api.completeCalendar.mock.calls).toEqual([
      ["google", { code: "the-code", state: "the-state" }],
    ]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("the-code");
  });

  it("continues after the user has signed in and joined", async () => {
    api.completeCalendar.mockResolvedValue(connected);
    open(CALLBACK);
    emit(null);
    await screen.findByRole("heading", { name: "Sign in" });
    expect(api.completeCalendar).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain("the-code");
    api.putMe.mockResolvedValue(profile({ member: false }));
    emit(fbUser());
    await userEvent.type(await screen.findByLabelText("Invite code"), "abcde fghjk");
    expect(api.completeCalendar).not.toHaveBeenCalled();
    api.joinClub.mockResolvedValue(profile());
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(api.completeCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.location.pathname).toBe("/crew"));
  });

  it("explains a cancelled connection", async () => {
    open("/calendar/callback/google?error=access_denied&state=the-state");
    emit(fbUser());
    expect(await screen.findByText(/You cancelled/)).toBeInTheDocument();
    expect(api.completeCalendar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Back to the calendar" }));
    expect(window.location.pathname).toBe("/crew");
  });

  it.each(["access_denied", "consent_required", "server_error"])(
    "explains Outlook's %s, also as a missing administrator approval, in our own words",
    async (error) => {
      open(`/calendar/callback/outlook?error=${error}&error_description=<b>Call+555</b>&state=s`);
      expect(window.location.search).toBe("");
      expect(JSON.stringify({ ...sessionStorage })).not.toContain("555");
      emit(fbUser());
      expect(await screen.findByRole("alert")).toHaveTextContent(/Outlook.*administrator must approve Blades/);
      expect(document.body).not.toHaveTextContent("555");
      expect(api.completeCalendar).not.toHaveBeenCalled();
    }
  );

  it("says so when it connected but the first sync failed", async () => {
    api.completeCalendar.mockResolvedValue({ ...connected, last_error: "Google is unavailable" });
    open(CALLBACK);
    emit(fbUser());
    expect(await screen.findByText("Google is unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Google Calendar is connected.")).toBeNull();
    expect(window.location.pathname).toBe("/crew");
  });

  it("shows why connecting failed", async () => {
    api.completeCalendar.mockRejectedValue(new ApiError("This link has expired", 400));
    open(CALLBACK);
    emit(fbUser());
    expect(await screen.findByText("This link has expired")).toBeInTheDocument();
  });

  it.each(["/calendar/callback/google", "/calendar/callback/other?code=a&state=b"])(
    "goes to the calendar when there is nothing to finish: %s",
    async (path) => {
      open(path);
      emit(fbUser());
      await waitFor(() => expect(window.location.pathname).toBe("/crew"));
      expect(api.completeCalendar).not.toHaveBeenCalled();
    }
  );
});

describe("fitness callback", () => {
  const CALLBACK = "/fitness/callback/whoop?code=the-code&state=abcd1234";
  const whoop = { provider: "whoop", configured: true, connected: true, shared: false };

  it("completes exactly once, then offers to share", async () => {
    api.completeFitness.mockResolvedValue(whoop);
    api.listFitnessConnections.mockResolvedValue([whoop]);
    api.syncFitness.mockResolvedValue(whoop);
    open(CALLBACK);
    expect(window.location.search).toBe("");
    emit(fbUser());
    expect(await screen.findByText("Share your WHOOP workouts?")).toBeInTheDocument();
    expect(screen.getByText("WHOOP is connected.")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/workouts");
    expect(api.completeFitness.mock.calls).toEqual([["whoop", { code: "the-code", state: "abcd1234" }]]);
    expect(api.completeCalendar).not.toHaveBeenCalled();
    expect(api.shareFitness).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("the-code");
  });

  it("continues after the user has signed in and joined", async () => {
    api.completeFitness.mockResolvedValue(whoop);
    open(CALLBACK);
    emit(null);
    await screen.findByRole("heading", { name: "Sign in" });
    expect(window.location.href).not.toContain("the-code");
    api.putMe.mockResolvedValue(profile({ member: false }));
    emit(fbUser());
    await userEvent.type(await screen.findByLabelText("Invite code"), "abcde fghjk");
    expect(api.completeFitness).not.toHaveBeenCalled();
    api.joinClub.mockResolvedValue(profile());
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(api.completeFitness).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.location.pathname).toBe("/workouts"));
  });

  it.each([
    ["access_denied", /You cancelled/],
    ["server_error", /WHOOP reported a problem/],
  ])("explains %s in our own words", async (error, message) => {
    open(`/fitness/callback/whoop?error=${error}&error_description=Call+555&state=abcd1234`);
    emit(fbUser());
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("555");
    expect(api.completeFitness).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Back to your workouts" }));
    expect(window.location.pathname).toBe("/workouts");
  });

  it.each(["/fitness/callback/google?code=a&state=b", "/fitness/callback/whoop"])(
    "goes to the workouts when there is nothing to finish: %s",
    async (path) => {
      open(path);
      expect(window.location.search).toBe("");
      emit(fbUser());
      await waitFor(() => expect(window.location.pathname).toBe("/workouts"));
      expect(api.completeFitness).not.toHaveBeenCalled();
    }
  );

  it("doesn't accept WHOOP as a calendar", async () => {
    open("/calendar/callback/whoop?code=a&state=b");
    emit(fbUser());
    await waitFor(() => expect(window.location.pathname).toBe("/crew"));
    expect(api.completeCalendar).not.toHaveBeenCalled();
  });
});

describe("welcome screen", () => {
  const newcomer = (over) => profile({ squad: null, squad_chosen: false, ...over });
  async function arrive(as, path = "/home") {
    api.putMe.mockResolvedValue(as);
    open(path);
    emit(fbUser());
    await screen.findByRole("heading", { name: "Welcome to Blades, Sam" });
  }
  const start = () => screen.getByRole("button", { name: "Get started" });

  it("follows the invite code, saves the squad, then opens the wanted page", async () => {
    api.putMe.mockResolvedValue(newcomer({ member: false }));
    api.joinClub.mockResolvedValue(newcomer());
    api.patchMe.mockResolvedValue(profile({ squad: "W2", squad_chosen: true }));
    open("/workouts");
    emit(fbUser());
    await userEvent.type(await screen.findByLabelText("Invite code"), "ABCDE-FGHJK");
    await userEvent.click(screen.getByRole("button", { name: "Join" }));
    await screen.findByRole("heading", { name: "Welcome to Blades, Sam" });
    expect(api.listWorkouts).not.toHaveBeenCalled();
    expect(start()).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "W2" }));
    expect(api.patchMe).not.toHaveBeenCalled();
    await userEvent.click(start());
    expect(api.patchMe).toHaveBeenCalledWith({ squad: "W2" });
    expect(await screen.findByRole("tab", { name: "Team Workouts" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/workouts");
  });

  it("accepts having no squad", async () => {
    api.patchMe.mockResolvedValue(newcomer({ squad_chosen: true }));
    await arrive(newcomer());
    await userEvent.click(screen.getByRole("button", { name: "No squad for now" }));
    await userEvent.click(start());
    expect(api.patchMe).toHaveBeenCalledWith({ squad: null });
    expect(await screen.findByText(/Choose where to go/)).toBeInTheDocument();
  });

  it("stays, with the choice and the reason, when saving fails", async () => {
    api.patchMe.mockRejectedValue(new ApiError("Server trouble", 500));
    await arrive(newcomer());
    await userEvent.click(screen.getByRole("button", { name: "M3" }));
    await userEvent.click(start());
    expect(await screen.findByRole("alert")).toHaveTextContent("Server trouble");
    expect(screen.getByRole("button", { name: "M3" })).toHaveAttribute("aria-pressed", "true");
    expect(start()).toBeEnabled();
  });

  it("tells coaches that they see every squad", async () => {
    await arrive(newcomer({ role: "coach" }));
    expect(screen.getByText(/you can see every squad/)).toBeInTheDocument();
  });

  it.each([
    ["has answered with no squad", { squad: null, squad_chosen: true }],
    ["uses an API from before the welcome screen", { squad: null }],
  ])("isn't shown to someone who %s", async (_who, over) => {
    api.putMe.mockResolvedValue(profile(over));
    open("/home");
    emit(fbUser());
    expect(await screen.findByText(/Choose where to go/)).toBeInTheDocument();
  });
});

describe("club membership", () => {
  const outsider = (over) => profile({ member: false, squad: null, ...over });

  it.each(["/home", "/workouts", "/crew"])("asks for the invite code on %s, then shows it", async (path) => {
    api.putMe.mockResolvedValue(outsider());
    open(path);
    emit(fbUser());
    const input = await screen.findByLabelText("Invite code");
    expect(api.listWorkouts).not.toHaveBeenCalled();
    expect(api.listEvents).not.toHaveBeenCalled();
    api.joinClub.mockResolvedValue(profile());
    await userEvent.type(input, " ABCDE-FGHJK {Enter}");
    await waitFor(() => expect(screen.queryByLabelText("Invite code")).toBeNull());
    expect(api.joinClub).toHaveBeenCalledWith("ABCDE-FGHJK");
    expect(window.location.pathname).toBe(path);
  });

  it("goes back to the wanted page after signing in and joining", async () => {
    api.putMe.mockResolvedValue(outsider());
    api.joinClub.mockResolvedValue(profile());
    open("/workouts");
    emit(null);
    await screen.findByRole("heading", { name: "Sign in" });
    emit(fbUser());
    await userEvent.type(await screen.findByLabelText("Invite code"), "x{Enter}");
    expect(await screen.findByRole("tab", { name: "My Workouts" })).toBeInTheDocument();
  });

  it.each([
    [403, /isn't right/],
    [429, /Too many wrong codes/],
    [0, /Can't reach/],
  ])("explains a %i, and still offers sign out", async (status, message) => {
    api.putMe.mockResolvedValue(outsider());
    open("/home");
    emit(fbUser());
    api.joinClub.mockRejectedValue(new ApiError("Can't reach the Blades server.", status));
    await userEvent.type(await screen.findByLabelText("Invite code"), "wrong{Enter}");
    expect(await screen.findByText(message)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(firebaseAuth.signOut).toHaveBeenCalled();
  });

  it("lets a listed coach in once their email is verified", async () => {
    const user = fbUser({ emailVerified: false });
    user.reload.mockImplementation(async () => (user.emailVerified = true));
    api.putMe.mockResolvedValueOnce(outsider({ email_verified: false }));
    open("/home");
    emit(user);
    const button = await screen.findByRole("button", { name: "I've verified it" });
    api.putMe.mockResolvedValueOnce(profile({ role: "coach" }));
    await userEvent.click(button);
    expect(await screen.findByText(/Welcome, Sam/)).toBeInTheDocument();
  });

  it.each([
    [false, "Enter your invite code"],
    [true, "Couldn't delete the workout"],
  ])("after a 403, with member: %s, shows: %s", async (member, expected) => {
    api.listWorkouts.mockResolvedValue([workout()]);
    api.getMe.mockResolvedValue(profile({ member }));
    open("/workouts");
    emit(fbUser());
    // As src/api/index.js does for a real 403
    api.deleteWorkout.mockImplementation(async () => {
      const error = new ApiError("No", 403);
      error.removedFromClub = await api.onForbidden.mock.lastCall[0]();
      throw error;
    });
    await userEvent.click(await screen.findByLabelText(/Delete Rowing workout/));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(expected)).toBeInTheDocument();
    if (!member) expect(screen.queryByText("Couldn't delete the workout")).toBeNull();
  });

  describe("for coaches", () => {
    const other = profile({ id: "2", name: "Alex Cox", email: "alex@example.com" });

    async function openMembers() {
      const me = profile({ role: "coach" });
      api.putMe.mockResolvedValue(me);
      api.listUsers.mockResolvedValue([me, other]);
      open("/workouts");
      emit(fbUser());
      await userEvent.click(await screen.findByLabelText("Account menu"));
      await userEvent.click(await screen.findByText("Manage members"));
      await screen.findByText("ABCDE-FGHJK");
    }

    it("copies the code", async () => {
      const user = userEvent.setup(); // provides a clipboard
      await openMembers();
      await user.click(screen.getByRole("button", { name: "Copy" }));
      expect(await screen.findByText("Invite code copied.")).toBeInTheDocument();
      expect(await navigator.clipboard.readText()).toBe("ABCDE-FGHJK");
    });

    it("replaces the code only after confirmation", async () => {
      await openMembers();
      await userEvent.click(screen.getByRole("button", { name: "Replace code" }));
      const dialog = await screen.findByRole("dialog", { name: "Replace the invite code?" });
      expect(api.rotateInvite).not.toHaveBeenCalled();
      api.rotateInvite.mockResolvedValue({ code: "MNPQR-STVWX" });
      await userEvent.click(within(dialog).getByRole("button", { name: "Replace code" }));
      expect(await screen.findByText("MNPQR-STVWX")).toBeInTheDocument();
    });

    it("removes a member after confirmation, then suggests a new code", async () => {
      await openMembers();
      await userEvent.click(screen.getByRole("button", { name: "Remove from club" }));
      const dialog = await screen.findByRole("dialog", { name: "Remove Alex Cox?" });
      expect(api.removeMember).not.toHaveBeenCalled();

      api.removeMember.mockRejectedValueOnce(new ApiError("Listed coaches can't be removed", 409));
      await userEvent.click(within(dialog).getByRole("button", { name: "Remove from club" }));
      expect(await within(dialog).findByText("Listed coaches can't be removed")).toBeInTheDocument();

      expect(dialog).toHaveTextContent(/removes alex@example.com.*calendar connections are deleted/);
      api.removeMember.mockRejectedValueOnce(new ApiError("Not found", 404)); // another coach was faster
      await userEvent.click(within(dialog).getByRole("button", { name: "Remove from club" }));
      expect(api.removeMember).toHaveBeenLastCalledWith("2");
      const next = await screen.findByRole("dialog", { name: "Alex Cox was removed" });
      expect(screen.queryByRole("group", { name: "Alex Cox" })).toBeNull();
      await userEvent.click(within(next).getByRole("button", { name: "Keep code" }));
      expect(api.rotateInvite).not.toHaveBeenCalled();
      expect(screen.getByText("ABCDE-FGHJK")).toBeInTheDocument();
    });
  });
});
