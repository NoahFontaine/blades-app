import { useState } from "react";
import { Button, Group } from "@mantine/core";
import { useAuth } from "../../authContext";
import { notifyError, notifySuccess } from "../../lib/notify";
import { useProfile } from "../../profileContext";

/** Buttons for someone whose email isn't verified yet. */
export default function VerifyEmail() {
  const { resendVerification, refreshVerification } = useAuth();
  const { profile, refreshProfile } = useProfile();
  const [busy, setBusy] = useState(false);

  async function run(action, failure) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      notifyError(failure, err);
    } finally {
      setBusy(false);
    }
  }

  const resend = () =>
    run(async () => {
      await resendVerification();
      notifySuccess(`Verification email sent to ${profile.email}.`);
    }, "Couldn't send the email");

  const check = () =>
    run(async () => {
      if (!(await refreshVerification())) {
        notifyError("Not verified yet", { message: "Open the link in the email we sent you first." });
        return;
      }
      await refreshProfile();
      notifySuccess("Email verified.");
    }, "Couldn't check your email status");

  return (
    <Group gap={6}>
      <Button size="compact-xs" variant="subtle" disabled={busy} onClick={resend}>
        Send email again
      </Button>
      <Button size="compact-xs" variant="subtle" disabled={busy} onClick={check}>
        I've verified it
      </Button>
    </Group>
  );
}
