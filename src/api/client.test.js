import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "./client";

const json = (status, body) => new Response(JSON.stringify(body), { status });

function setup(...responses) {
  const fetch = vi.fn();
  responses.forEach((r) => (r instanceof Error ? fetch.mockRejectedValueOnce(r) : fetch.mockResolvedValueOnce(r)));
  const getToken = vi.fn(async (force) => (force ? "fresh" : "cached"));
  return { fetch, getToken, request: createApiClient({ baseUrl: "http://api.test/", getToken, fetch }) };
}

describe("api client", () => {
  it("sends the token, query and JSON body", async () => {
    const { request, fetch } = setup(json(201, { id: "1" }));
    const result = await request("/workouts", {
      method: "POST",
      query: { scope: "me", squad: undefined },
      body: { sport: "Rowing" },
    });
    expect(result).toEqual({ id: "1" });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("http://api.test/workouts?scope=me");
    expect(options).toMatchObject({
      method: "POST",
      headers: { Authorization: "Bearer cached", "Content-Type": "application/json" },
      body: '{"sport":"Rowing"}',
    });
  });

  it("retries a 401 once with a refreshed token", async () => {
    const { request, fetch, getToken } = setup(json(401, { detail: "expired" }), json(200, []));
    await expect(request("/users")).resolves.toEqual([]);
    expect(getToken.mock.calls).toEqual([[false], [true]]);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer fresh");
  });

  it("gives up after a second 401", async () => {
    const { request, fetch } = setup(json(401, {}), json(401, { detail: "Invalid token" }));
    await expect(request("/users")).rejects.toMatchObject({ status: 401, message: "Invalid token" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([403, 409, 500, 503])("does not retry a %i", async (status) => {
    const { request, fetch } = setup(json(status, { detail: "No" }));
    await expect(request("/users")).rejects.toMatchObject({ status, message: "No" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("makes validation errors readable", async () => {
    const detail = [{ loc: ["body", "duration"], msg: "must be greater than 0", type: "x" }];
    const { request } = setup(json(422, { detail }));
    await expect(request("/workouts")).rejects.toThrow("duration: must be greater than 0");
  });

  it("copes with an error page that isn't JSON", async () => {
    const { request } = setup(new Response("<html>Bad gateway</html>", { status: 502 }));
    await expect(request("/me")).rejects.toThrow("The Blades server had a problem (502)");
  });

  it("explains an unreachable server", async () => {
    const { request } = setup(new TypeError("Failed to fetch"));
    const error = await request("/me").catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0 });
    expect(error.message).toMatch(/Can't reach the Blades server/);
  });

  it("returns null for 204 and rejects a success that isn't JSON", async () => {
    const { request } = setup(new Response(null, { status: 204 }), new Response("<html>", { status: 200 }));
    await expect(request("/workouts/1", { method: "DELETE" })).resolves.toBeNull();
    await expect(request("/me")).rejects.toThrow("unexpected answer");
  });

  it("doesn't call the server without a token", async () => {
    const { request, fetch, getToken } = setup();
    getToken.mockRejectedValue(new ApiError("You are signed out.", 401));
    await expect(request("/me")).rejects.toThrow("signed out");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says so when the API address is missing", async () => {
    const request = createApiClient({ baseUrl: undefined, getToken: async () => "t" });
    await expect(request("/me")).rejects.toThrow("VITE_API_BASE");
  });
});
