# Blades app

The PCBC Blades rowing club app: React, Vite and Mantine, with Firebase sign-in. It talks to BladeAPI.

## Run it

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in.
3. `npm run dev`

Checks: `npm run lint`, `npm run build`, `npm test`.

## Sign-in setup

In the Firebase console, under Authentication:
- Enable the Google and Email/Password providers.
- Add the app's address to the authorized domains.

Microsoft sign-in was removed because it needs a paid Azure account. To bring it back, revert the commit
"Remove Microsoft sign-in".

Leave `VITE_FIREBASE_AUTH_EMULATOR_URL` unset on Render.

## Where things are

- `src/api/`: the only place that calls BladeAPI. It adds the Firebase token to every request.
- `src/Auth.jsx`, `src/Profile.jsx`: the Firebase user, and the Blades profile (squad and role).
- `src/Gates.jsx`: decides who can open a page.
- `src/pages/components/calendar/`: the parts of the calendar. `src/lib/ics.js` reads .ics files.
- `src/connectionKinds.js`, `src/pages/components/connections/`: connecting and syncing, shared by calendars and
  fitness trackers (WHOOP). Synced workouts are private until the user turns sharing on.
- `src/lib/providerCallback.js`: takes the code from Google, Outlook or WHOOP out of the address bar before the app
  starts. WHOOP returns to `/fitness/callback/whoop`.
- `src/lib/dates.js`: workout dates are plain `YYYY-MM-DD` days. Use these helpers, not `new Date(text)`.
