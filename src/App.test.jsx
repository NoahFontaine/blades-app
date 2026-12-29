import { StrictMode } from "react";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as firebaseAuth from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ApiError } from "./api/client";
import * as api from "./api";

const fake = vi.hoisted(() => ({ auth: { currentUser: null }, listeners: new Set() }));

vi.mock("./lib/firebase", () => ({ auth: fake.auth }));
vi.mock("./api");
vi.mock("firebase/auth", () => {
  class GoogleAuthProvider {
    providerId = "google.com";
  }
  class OAuthProvider {
    constructor(id) {
      this.providerId = id;
    }
    setCustomParameters(params) {
      this.params = params;
    }
  }
  return {
    GoogleAuthProvider,
    OAuthProvider,
    onAuthStateChanged: (_auth, listener) => {
      fake.listeners.add(listener);
      return () => fake.listeners.delete(listener);
    },
    getRedirectResult: vi.fn(),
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
  ...over,
});
const profile = (over) => ({
  id: "1",
  name: "Sam Rower",
  email: "sam@example.com",
  squad: "M1",
  role: "athlete",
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
  render(
    <StrictMode>
      <MantineProvider env="test">
        <Notifications />
        <App />
      </MantineProvider>
    </StrictMode>
  );
}

beforeEach(() => {
  fake.auth.currentUser = null;
  sessionStorage.clear();
  firebaseAuth.getRedirectResult.mockResolvedValue(null);
  firebaseAuth.updateProfile.mockResolvedValue();
  firebaseAuth.sendEmailVerification.mockResolvedValue();
  api.putMe.mockResolvedValue(profile());
  api.listWorkouts.mockResolvedValue([]);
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
    api.putMe.mockResolvedValueOnce(profile({ id: "2", name: "Alex Cox" }));
    emit(fbUser({ uid: "u2" }));
    expect(await screen.findByText(/Welcome, Alex/)).toBeInTheDocument();
    await act(async () => finishFirst(profile()));
    expect(screen.getByText(/Welcome, Alex/)).toBeInTheDocument();
  });
});

describe("signing in", () => {
  async function openSignIn() {
    open("/signin");
    emit(null);
    await screen.findByRole("heading", { name: "Sign in" });
  }

  it("lets Microsoft work, school and personal accounts in", async () => {
    await openSignIn();
    await userEvent.click(screen.getByRole("button", { name: "Continue with Microsoft" }));
    expect(firebaseAuth.signInWithPopup.mock.calls[0][1]).toMatchObject({
      providerId: "microsoft.com",
      params: { tenant: "common" },
    });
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
    sessionStorage.setItem("blades_redirect_provider", "Microsoft");
    firebaseAuth.getRedirectResult.mockRejectedValueOnce(
      code("account-exists-with-different-credential")
    );
    await openSignIn();
    expect(await screen.findByText(/Sign in with Google or email and password/)).toBeInTheDocument();
  });

  it("explains a redirect whose result was lost", async () => {
    sessionStorage.setItem("blades_redirect_provider", "Google");
    await openSignIn();
    expect(await screen.findByText(/Sign-in didn't complete/)).toBeInTheDocument();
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

  it.each([
    ["an athlete's squad", profile(), "squad"],
    ["everyone for a coach", profile({ role: "coach", squad: null }), "all"],
  ])("team view asks for %s", async (_name, me, scope) => {
    await openWorkouts(me);
    await userEvent.click(screen.getByRole("tab", { name: "Team Workouts" }));
    await waitFor(() => expect(api.listWorkouts).toHaveBeenCalledWith({ scope, limit: 1000 }));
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

  it("lets a coach promote a member but not change themselves", async () => {
    const me = profile({ role: "coach" });
    const other = profile({ id: "2", name: "Alex Cox", email: null });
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
