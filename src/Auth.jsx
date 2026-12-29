import { useEffect, useMemo, useRef, useState } from "react";
import {
  GoogleAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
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

async function signinWith(providerName) {
  const provider = PROVIDERS[providerName];
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err?.code !== "auth/popup-blocked") throw toAuthError(err, providerName);
    try {
      sessionStorage.setItem(REDIRECT_KEY, providerName);
      await signInWithRedirect(auth, provider);
    } catch (redirectErr) {
      sessionStorage.removeItem(REDIRECT_KEY);
      throw toAuthError(redirectErr, providerName);
    }
  }
}

/** Finishes a redirect sign-in after the page reloads. Resolves to an error to show, or null. */
async function finishRedirect() {
  const providerName = sessionStorage.getItem(REDIRECT_KEY);
  sessionStorage.removeItem(REDIRECT_KEY);
  try {
    const result = await getRedirectResult(auth);
    // Browsers that block third-party storage lose the result without raising an error.
    if (providerName && !result && !auth.currentUser) {
      return toAuthError({ code: "auth/redirect-incomplete" }, providerName);
    }
    return null;
  } catch (err) {
    return toAuthError(err, providerName ?? undefined);
  }
}

async function signinWithEmail(email, password) {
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

  useEffect(
    () =>
      onAuthStateChanged(auth, (fbUser) => {
        // Firebase reports a new account before its name is saved; signupWithEmail publishes it instead.
        if (signingUp.current) return;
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
    async function signupWithEmail(name, email, password) {
      signingUp.current = true;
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
        setUser(toUser(fbUser, name));
        return { verificationSent: verification.status === "fulfilled" };
      } catch (err) {
        throw toAuthError(err);
      } finally {
        signingUp.current = false;
      }
    }

    /** Picks up a verification done in another tab. Resolves to whether the email is verified. */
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
