const MESSAGES = {
  "invalid-credential": "Invalid email or password.",
  "invalid-login-credentials": "Invalid email or password.",
  "wrong-password": "Invalid email or password.",
  "user-not-found": "Invalid email or password.",
  "invalid-email": "That email address isn't valid.",
  "missing-email": "Enter your email address.",
  "missing-password": "Enter your password.",
  "email-already-in-use":
    "An account with this email already exists. Sign in instead, with Google or Microsoft if that is how you first joined.",
  "weak-password": "Password too weak. Use at least 6 characters.",
  "password-does-not-meet-requirements": "That password doesn't meet the password requirements.",
  "user-disabled": "This account has been disabled. Contact your coach.",
  "too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "network-request-failed": "Can't reach the sign-in service. Check your connection and try again.",
  timeout: "The sign-in service took too long to answer. Try again.",
  "popup-blocked": "The sign-in window was blocked. Allow popups for this site and try again.",
  "popup-closed-by-user": "The sign-in window was closed before you finished.",
  "cancelled-popup-request": "Another sign-in window was opened. Finish signing in there.",
  "user-cancelled": "Sign-in was cancelled, or permission was not given.",
  "redirect-incomplete":
    "Sign-in didn't complete. Allow popups for this site and try again.",
  "unauthorized-domain": "This web address isn't authorized in the Firebase Authentication settings.",
  "operation-not-allowed": "This sign-in method isn't enabled in the Firebase console.",
  "configuration-not-found": "Sign-in isn't set up in the Firebase console yet.",
  "invalid-api-key": "Invalid Firebase API key.",
  "user-token-expired": "Your session has expired. Sign in again.",
  "web-storage-unsupported": "Your browser is blocking storage. Allow cookies for this site and try again.",
};

const METHODS = ["Google", "Microsoft", "email and password"];

/** Readable message for a Firebase Auth error. `provider` is the sign-in method being tried. */
export function authErrorMessage(err, provider) {
  const code = String(err?.code || "").replace(/^auth\//, "");

  if (code === "account-exists-with-different-credential") {
    const email = err?.customData?.email;
    const others = METHODS.filter((m) => m !== provider).join(" or ");
    return `${email || "This email"} already has a Blades account that uses a different sign-in method. Sign in with ${others}, whichever you used before.`;
  }
  // For Google and Microsoft this code means the provider's answer was refused, not a bad password.
  if (code === "invalid-credential" && provider) {
    return `${provider} sign-in was refused. Try again, or use another sign-in method.`;
  }
  // The real code is "auth/api-key-not-valid.-please-pass-a-valid-api-key."
  if (code.startsWith("api-key-not-valid")) return MESSAGES["invalid-api-key"];

  return MESSAGES[code] || "Authentication failed. Please try again.";
}

/** Wraps a Firebase error so `message` can be shown to the user, keeping `code`. */
export function toAuthError(err, provider) {
  const wrapped = new Error(authErrorMessage(err, provider), { cause: err });
  wrapped.code = err?.code;
  return wrapped;
}
