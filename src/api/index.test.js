import { beforeAll, beforeEach, expect, it, vi } from "vitest";

// The real Firebase SDK and the real API client run here; only the network is faked.
const encode = (value) => btoa(JSON.stringify(value)).replace(/=+$/, "");
const idToken = (name) =>
  `${encode({ alg: "none" })}.${encode({ sub: "u1", name, iat: 1, exp: Math.floor(Date.now() / 1000) + 3600 })}.x`;
const OLD = idToken("old");
const NEW = idToken("new");

const calls = [];
let apiStatuses = [];
let api;
let firebase;

const answer = (status, body) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function fakeFetch(url, { method, headers, body } = {}) {
  const { origin, pathname, search } = new URL(url);
  if (origin === "http://api.test") {
    calls.push({
      call: `${method} ${pathname}${search}`,
      token: new Headers(headers).get("Authorization"),
      body: body && JSON.parse(body),
    });
    const status = apiStatuses.shift() ?? 200;
    return answer(status, status === 200 ? { ok: true } : { detail: "Nope" });
  }
  if (pathname.endsWith("accounts:signInWithPassword"))
    return answer(200, { localId: "u1", idToken: OLD, refreshToken: "r", expiresIn: "3600" });
  if (pathname.endsWith("accounts:lookup")) return answer(200, { users: [{ localId: "u1" }] });
  if (pathname.endsWith("/token"))
    return answer(200, { id_token: NEW, access_token: NEW, refresh_token: "r", expires_in: "3600" });
  throw new Error(`Unexpected request: ${url}`);
}

beforeAll(async () => {
  vi.stubGlobal("fetch", fakeFetch);
  const { signInWithEmailAndPassword, signOut } = await import("firebase/auth");
  const { auth } = await import("../lib/firebase");
  api = await import("./index");
  firebase = {
    signIn: () => signInWithEmailAndPassword(auth, "a@b.com", "pw"),
    signOut: () => signOut(auth),
  };
});

beforeEach(async () => {
  calls.length = 0;
  apiStatuses = [];
  await firebase.signIn();
});

it.each([
  ["PUT /me", () => api.putMe({ name: "Sam" }), { name: "Sam" }],
  ["PATCH /me", () => api.patchMe({ squad: null }), { squad: null }],
  ["GET /me", () => api.getMe()],
  ["POST /join", () => api.joinClub("ABCDE"), { code: "ABCDE" }],
  ["GET /invite", () => api.getInvite()],
  ["POST /invite/rotate", () => api.rotateInvite()],
  ["DELETE /users/7/membership", () => api.removeMember("7")],
  ["GET /users", () => api.listUsers()],
  ["PATCH /users/a%2Fb/role", () => api.setUserRole("a/b", "coach"), { role: "coach" }],
  ["GET /workouts?scope=me&limit=1000", () => api.listWorkouts({ scope: "me", limit: 1000 })],
  ["POST /workouts", () => api.createWorkout({ sport: "Rowing" }), { sport: "Rowing" }],
  ["DELETE /workouts/7", () => api.deleteWorkout("7")],
  [
    "GET /events?from=2025-03-03T00%3A00%3A00%2B01%3A00&to=2025-03-10T00%3A00%3A00%2B01%3A00&scope=me",
    () => api.listEvents({ from: "2025-03-03T00:00:00+01:00", to: "2025-03-10T00:00:00+01:00", scope: "me" }),
  ],
  ["POST /events", () => api.createEvent({ title: "x" }), { title: "x" }],
  ["PATCH /events/7", () => api.updateEvent("7", { title: "x" }), { title: "x" }],
  ["DELETE /events/7", () => api.deleteEvent("7")],
  ["POST /events/import", () => api.importEvents([{ uid: "a" }]), { events: [{ uid: "a" }] }],
  ["GET /hidden-times", () => api.listHiddenTimes()],
  ["POST /hidden-times", () => api.hideTime({ provider: "google" }), { provider: "google" }],
  ["DELETE /hidden-times/7", () => api.restoreHiddenTime("7")],
  ["GET /calendar/connections", () => api.listConnections()],
  ["POST /calendar/google/connect", () => api.connectCalendar("google")],
  ["POST /calendar/google/complete", () => api.completeCalendar("google", { code: "c", state: "s" }), { code: "c", state: "s" }],
  ["POST /calendar/outlook/sync", () => api.syncCalendar("outlook")],
  ["GET /fitness/connections", () => api.listFitnessConnections()],
  ["POST /fitness/whoop/connect", () => api.connectFitness("whoop")],
  ["POST /fitness/whoop/complete", () => api.completeFitness("whoop", { code: "c", state: "s" }), { code: "c", state: "s" }],
  ["POST /fitness/whoop/sync", () => api.syncFitness("whoop")],
  ["PATCH /fitness/whoop", () => api.shareFitness("whoop", true), { shared: true }],
  ["DELETE /fitness/whoop", () => api.disconnectFitness("whoop")],
  ["GET /fitness/hidden-workouts", () => api.listHiddenWorkouts()],
  ["PUT /fitness/hidden-workouts/7", () => api.hideWorkout("7")],
  ["DELETE /fitness/hidden-workouts/7", () => api.restoreWorkout("7")],
  ["DELETE /calendar/google", () => api.disconnectCalendar("google")],
])("%s carries the Firebase token", async (call, run, body) => {
  await run();
  expect(calls).toEqual([{ call, token: `Bearer ${OLD}`, body }]);
});

it("asks Firebase for a new token after a 401", async () => {
  apiStatuses = [401, 200];
  await expect(api.listUsers()).resolves.toEqual({ ok: true });
  expect(calls.map((c) => c.token)).toEqual([`Bearer ${OLD}`, `Bearer ${NEW}`]);
});

it("doesn't call the API when signed out", async () => {
  await firebase.signOut();
  await expect(api.listUsers()).rejects.toMatchObject({ status: 401 });
  expect(calls).toEqual([]);
});

it("checks membership after a 403, except for a wrong invite code", async () => {
  const listener = vi.fn(async () => true);
  const stop = api.onForbidden(listener);
  apiStatuses = [403];
  await expect(api.listUsers()).rejects.toMatchObject({ status: 403, removedFromClub: true });
  apiStatuses = [403, 500];
  await expect(api.joinClub("x")).rejects.toMatchObject({ status: 403 });
  await expect(api.listUsers()).rejects.toMatchObject({ status: 500 });
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
});
