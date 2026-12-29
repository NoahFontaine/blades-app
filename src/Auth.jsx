import { useEffect, useMemo, useRef, useState } from "react";
import {
  GoogleAuthProvider,
  OAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
} from "firebase/auth";
import { AuthContext } from "./authContext";
import { toAuthError } from "./lib/authErrors";
import { auth } from "./lib/firebase";

const googleProvider = new GoogleAuthProvider();
const microsoftProvider = new OAuthProvider("microsoft.com");
// "common" accepts work, school and personal Microsoft accounts.
microsoftProvider.setCustomParameters({ tenant: "common", prompt: "select_account" });

const PROVIDERS = { Google: googleProvider, Microsoft: microsoftProvider };
const REDIRECT_KEY = "blades_redirect_provider";
const FORGET_KEY = "blades_redirect_forget";
const TOKEN_REFRESH_TIMEOUT_MS = 10_000;

/**
 * "Remember me": stay signed in until sign-out, or only until this tab closes.
 * Firebase queues this ahead of the sign-in that follows, so callers don't wait for it. Waiting
 * could make a browser treat the sign-in popup as unrequested and block it.
 */
function rememberSignIn(remember) {
  setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence).catch((err) =>
    console.error("Couldn't apply Remember me:", err)
  );
}

/**
 * After an email is verified, the cached ID token can still say it isn't for up to an hour, and the
 * API would keep a coach as an athlete. A failed or slow refresh must not lock the user out.
 */
async function syncVerifiedClaim(fbUser) {
  if (!fbUser.emailVerified) return;
  let timer;
  const timeout = new Promise((resolve) => (timer = setTimeout(resolve, TOKEN_REFRESH_TIMEOUT_MS)));
  const refresh = async () => {
    const { claims } = await fbUser.getIdTokenResult();
    if (!claims.email_verified) await fbUser.getIdToken(true);
  };
  try {
    await Promise.race([refresh(), timeout]);
  } catch (err) {
    console.error("Couldn't refresh the sign-in token:", err);
  } finally {
    clearTimeout(timer);
  }
}

/** `signupName` is set only right after an email sign-up; see ProfileProvider. */
function toUser(fbUser, signupName = null) {
  return {
    uid: fbUser.uid,
    signupName,
    email: fbUser.email || null,
    emailVerified: fbUser.emailVerified,
    photoURL: fbUser.photoURL || null,
  };
}

async function signinWith(providerName, remember) {
  const provider = PROVIDERS[providerName];
  rememberSignIn(remember);
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err?.code !== "auth/popup-blocked") throw toAuthError(err, providerName);
    try {
      sessionStorage.setItem(REDIRECT_KEY, providerName);
      if (!remember) sessionStorage.setItem(FORGET_KEY, "1");
      await signInWithRedirect(auth, provider);
    } catch (redirectErr) {
      sessionStorage.removeItem(REDIRECT_KEY);
      sessionStorage.removeItem(FORGET_KEY);
      throw toAuthError(redirectErr, providerName);
    }
  }
}

/** Finishes a redirect sign-in after the page reloads. Resolves to an error to show, or null. */
async function finishRedirect() {
  const providerName = sessionStorage.getItem(REDIRECT_KEY);
  const forget = sessionStorage.getItem(FORGET_KEY) !== null;
  sessionStorage.removeItem(REDIRECT_KEY);
  sessionStorage.removeItem(FORGET_KEY);
  try {
    const result = await getRedirectResult(auth);
    // The reload reset Firebase to its default of remembering; this also moves the stored user.
    if (result && forget) rememberSignIn(false);
    // Browsers that block third-party storage lose the result without raising an error.
    if (providerName && !result && !auth.currentUser) {
      return toAuthError({ code: "auth/redirect-incomplete" }, providerName);
    }
    return null;
  } catch (err) {
    return toAuthError(err, providerName ?? undefined);
  }
}

async function signinWithEmail(email, password, remember) {
  rememberSignIn(remember);
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    throw toAuthError(err);
  }
}

async function sendResetEmail(email) {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    // Don't reveal whether an address has an account.
    if (err?.code !== "auth/user-not-found") throw toAuthError(err);
  }
}

async function resendVerification() {
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    throw toAuthError(err);
  }
}

async function signout() {
  await firebaseSignOut(auth);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);
  const [redirectError, setRedirectError] = useState(null);
  const signingUp = useRef(false);
  const latestUser = useRef(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (fbUser) => {
        // Firebase reports a new account before its name is saved; signupWithEmail publishes it instead.
        if (signingUp.current) return;
        latestUser.current = fbUser;
        if (fbUser) {
          await syncVerifiedClaim(fbUser);
          if (latestUser.current !== fbUser) return; // signed out or switched account meanwhile
        }
        setUser(fbUser ? toUser(fbUser) : null);
        setInitializing(false);
      }),
    []
  );

  useEffect(() => {
    finishRedirect().then((err) => {
      if (err) setRedirectError(err);
    });
  }, []);

  const value = useMemo(() => {
    /** Resolves to `{verificationSent}`. The account exists even when that is false. */
    async function signupWithEmail(name, email, password, remember) {
      signingUp.current = true;
      rememberSignIn(remember);
      try {
        const { user: fbUser } = await createUserWithEmailAndPassword(auth, email, password);
        const [named, verification] = await Promise.allSettled([
          // The new token carries the name, in case the API can't be reached until a later visit.
          updateProfile(fbUser, { displayName: name }).then(() => fbUser.getIdToken(true)),
          sendEmailVerification(fbUser),
        ]);
        for (const step of [named, verification]) {
          if (step.status === "rejected") console.error("Sign-up step failed:", step.reason);
        }
        latestUser.current = fbUser;
        setUser(toUser(fbUser, name));
        return { verificationSent: verification.status === "fulfilled" };
      } catch (err) {
        throw toAuthError(err);
      } finally {
        signingUp.current = false;
      }
    }

    /** Picks up a verification done in another tab. Resolves to whether the email is verified.
     *  The Blades profile still has to be refreshed afterwards. */
    async function refreshVerification() {
      try {
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
      } catch (err) {
        throw toAuthError(err);
      }
      setUser(toUser(auth.currentUser));
      return auth.currentUser.emailVerified;
    }

    return {
      user,
      initializing,
      redirectError,
      clearRedirectError: () => setRedirectError(null),
      signinWith,
      signinWithEmail,
      signupWithEmail,
      sendResetEmail,
      resendVerification,
      refreshVerification,
      signout,
    };
  }, [user, initializing, redirectError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
