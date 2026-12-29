import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { patchMe, putMe } from "./api";
import { useAuth } from "./authContext";
import { ProfileContext } from "./profileContext";

const EMPTY = { uid: null, profile: null, error: null };

export function ProfileProvider({ children }) {
  const { user } = useAuth();
  const [state, setState] = useState(EMPTY);
  const requestedFor = useRef(null);

  const load = useCallback(async (target) => {
    requestedFor.current = target;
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
    if (requestedFor.current !== target) return; // signed out or switched account meanwhile
    setState((prev) =>
      // A failed refresh shouldn't take a working page away.
      next.error && prev.uid === target.uid && prev.profile ? prev : next
    );
  }, []);

  useEffect(() => {
    if (!user) {
      requestedFor.current = null;
      setState(EMPTY);
    } else if (requestedFor.current !== user) {
      // The check keeps StrictMode's second effect run from sending PUT /me twice.
      load(user);
    }
  }, [user, load]);

  const value = useMemo(() => {
    const current = user && state.uid === user.uid ? state : EMPTY;
    return {
      status: current.profile ? "ready" : current.error ? "error" : "loading",
      profile: current.profile,
      error: current.error,
      isCoach: current.profile?.role === "coach",
      retry: () => {
        setState(EMPTY);
        return load(user);
      },
      updateSquad: async (squad) => {
        const profile = await patchMe({ squad });
        setState((prev) => (prev.profile?.id === profile.id ? { ...prev, profile } : prev));
      },
    };
  }, [user, state, load]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
