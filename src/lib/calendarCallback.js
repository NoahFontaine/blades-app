// Google and Outlook send the user back to /calendar/callback/<provider>?code=...&state=...
// or with ?error=...&error_description=... The description is ignored: anyone could write it in a link.
// Those values are taken out of the address bar before anything else runs, and kept in this tab's
// sessionStorage, so they survive a sign-in and never reach another site in a Referer header.
const KEY = "blades_calendar_callback";
const MAX_AGE_MS = 10 * 60 * 1000; // `state` expires after 10 minutes

export const PROVIDER_NAMES = { google: "Google Calendar", outlook: "Outlook" };

const callbackPath = (provider) => `/calendar/callback/${provider}`;

/** Call once, before the app renders. */
export function captureCalendarCallback() {
  const { pathname, search } = window.location;
  const provider = /^\/calendar\/callback\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (!provider || !search) return;
  const params = new URLSearchParams(search);
  window.history.replaceState(null, "", pathname);
  if (!Object.hasOwn(PROVIDER_NAMES, provider)) return;
  sessionStorage.setItem(
    KEY,
    JSON.stringify({
      provider,
      code: params.get("code"),
      state: params.get("state"),
      error: params.get("error"),
      at: Date.now(),
    })
  );
}

function read() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    return saved && Date.now() - saved.at < MAX_AGE_MS ? saved : null;
  } catch {
    return null;
  }
}

/** Where a user who had to sign in first should continue, or null. */
export function pendingCallbackPath() {
  const saved = read();
  return saved && callbackPath(saved.provider);
}

/** Returns the waiting callback and forgets it, so it can only be used once. */
export function takeCalendarCallback(provider) {
  const saved = read();
  sessionStorage.removeItem(KEY);
  return saved?.provider === provider ? saved : null;
}
