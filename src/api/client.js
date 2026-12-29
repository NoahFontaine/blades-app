// Long enough for a sleeping Render instance to wake up.
const TIMEOUT_MS = 75_000;

/** `message` is safe to show to the user. `status` is 0 when no response arrived. */
export class ApiError extends Error {
  constructor(message, status = 0, options) {
    super(message, options);
    this.name = "ApiError";
    this.status = status;
  }
}

const FALLBACKS = {
  401: "Your session has expired. Sign out and sign in again.",
  403: "You don't have permission to do that.",
  404: "That could not be found.",
  422: "Some of the values aren't valid.",
};

function detailMessage(detail) {
  if (typeof detail === "string") return detail;
  // FastAPI validation errors: [{loc: ["body", "duration"], msg: "..."}]
  if (Array.isArray(detail)) {
    return detail
      .filter((item) => item?.msg)
      .map(({ loc, msg }) => {
        const field = loc?.filter((part) => part !== "body" && part !== "query").join(".");
        return field ? `${field}: ${msg}` : msg;
      })
      .join("; ");
  }
  return "";
}

async function errorFrom(response) {
  const body = await response.json().catch(() => null);
  const message =
    detailMessage(body?.detail) ||
    FALLBACKS[response.status] ||
    `The Blades server had a problem (${response.status}). Try again.`;
  return new ApiError(message, response.status);
}

function buildUrl(baseUrl, path, query) {
  if (!baseUrl) throw new ApiError("The app isn't configured: VITE_API_BASE is missing.");
  const params = new URLSearchParams(
    Object.entries(query ?? {}).filter(([, value]) => value != null)
  ).toString();
  return `${baseUrl.replace(/\/+$/, "")}${path}${params ? `?${params}` : ""}`;
}

/**
 * `getToken(forceRefresh)` resolves to a Firebase ID token.
 * Returns `request(path, {method, query, body})`, which resolves to parsed JSON (null for 204).
 */
export function createApiClient({ baseUrl, getToken, fetch = (...args) => globalThis.fetch(...args) }) {
  return async function request(path, { method = "GET", query, body } = {}) {
    const url = buildUrl(baseUrl, path, query);

    const send = async (forceRefresh) => {
      const headers = { Authorization: `Bearer ${await getToken(forceRefresh)}` };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      try {
        return await fetch(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (cause) {
        throw new ApiError(
          "Can't reach the Blades server. Check your connection and try again.",
          0,
          { cause }
        );
      }
    };

    let response = await send(false);
    if (response.status === 401) response = await send(true);
    if (!response.ok) throw await errorFrom(response);
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch (cause) {
      throw new ApiError("The Blades server sent an unexpected answer.", response.status, { cause });
    }
  };
}
