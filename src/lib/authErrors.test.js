import { describe, expect, it } from "vitest";
import { authErrorMessage, toAuthError } from "./authErrors";

describe("authErrorMessage", () => {
  it.each(["invalid-credential", "invalid-login-credentials", "wrong-password", "user-not-found"])(
    "doesn't reveal which part was wrong for %s",
    (code) => expect(authErrorMessage({ code: `auth/${code}` })).toBe("Invalid email or password.")
  );

  it("doesn't blame a password when a provider is refused", () => {
    const message = authErrorMessage({ code: "auth/invalid-credential" }, "Microsoft");
    expect(message).toMatch(/^Microsoft sign-in was refused/);
  });

  it("says what to do when the email uses another sign-in method", () => {
    const err = {
      code: "auth/account-exists-with-different-credential",
      customData: { email: "a@b.com" },
    };
    const message = authErrorMessage(err, "Microsoft");
    expect(message).toContain("a@b.com");
    expect(message).toContain("Sign in with Google or email and password");
  });

  it("recognises Firebase's odd API key code", () => {
    const code = "auth/api-key-not-valid.-please-pass-a-valid-api-key.";
    expect(authErrorMessage({ code })).toBe("Invalid Firebase API key.");
  });

  it.each([undefined, {}, { code: "auth/something-new" }])("has a fallback for %o", (err) =>
    expect(authErrorMessage(err)).toBe("Authentication failed. Please try again.")
  );

  it("keeps the code on the wrapped error", () => {
    expect(toAuthError({ code: "auth/weak-password" })).toMatchObject({
      code: "auth/weak-password",
      message: expect.stringContaining("too weak"),
    });
  });
});
