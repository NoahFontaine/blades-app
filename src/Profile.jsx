import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMe, joinClub, onForbidden, patchMe, putMe } from "./api";
import { useAuth } from "./authContext";
import { ProfileContext } from "./profileContext";

const EMPTY = { uid: null, profile: null, error: null };

export function ProfileProvider({ children }) {
  const { user } = useAuth();
  const [state, setState] = useState(EMPTY);
  const current = useRef(null); // the latest load, as {uid}

  const load = useCallback(async (target) => {
    const thisLoad = { uid: target.uid };
    current.current = thisLoad;
    const body = {};
    // Only for a new email account: on later logins it would overwrite a name the user edited.
    if (target.signupName) body.name = target.signupName;
    if (target.photoURL) body.photo_url = target.photoURL;
    let next;
    try {
      next = { uid: target.uid, profile: await putMe(body), error: null };
    } catch (error) {
      next = { uid: target.uid, profile: null, error };
    }
    if (current.current !== thisLoad) return; // signed out or switched account meanwhile
    setState(next);
  }, []);

  useEffect(() => {
    if (!user) {
      current.current = null;
      setState(EMPTY);
    } else if (current.current?.uid !== user.uid) {
      // The check keeps StrictMode's second effect run from sending PUT /me twice.
      load(user);
    }
  }, [user, load]);

  const replace = useCallback(
    (profile) => setState((prev) => (prev.profile?.id === profile.id ? { ...prev, profile } : prev)),
    []
  );

  // A 403 can mean a coach removed this user from the club, or changed their role, meanwhile.
  useEffect(
    () =>
      onForbidden(async () => {
        try {
          const profile = await getMe();
          replace(profile);
          return !profile.member;
        } catch {
          return false; // the page shows the original error
        }
      }),
    [replace]
  );

  const value = useMemo(() => {
    const shown = user && state.uid === user.uid ? state : EMPTY;
    return {
      status: shown.profile ? "ready" : shown.error ? "error" : "loading",
      profile: shown.profile,
      error: shown.error,
      isCoach: shown.profile?.role === "coach",
      retry: () => {
        setState(EMPTY);
        return load(user);
      },
      join: async (code) => replace(await joinClub(code)),
      updateProfile: async (changes) => replace(await patchMe(changes)),
      /** Asks the API to re-read the sign-in token. Rejects on failure, keeping the old profile. */
      refreshProfile: async () => replace(await putMe({})),
    };
  }, [user, state, load, replace]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
