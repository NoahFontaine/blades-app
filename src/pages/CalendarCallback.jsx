import { useEffect, useRef, useState } from "react";
import { Button, Center, Loader, Stack, Text, Title } from "@mantine/core";
import { useNavigate, useParams } from "react-router-dom";
import { completeCalendar } from "../api";
import { PROVIDER_NAMES, takeCalendarCallback } from "../lib/calendarCallback";
import { notifyError, notifySuccess } from "../lib/notify";

// Outlook also answers "access_denied" when an administrator has to approve the app, so the
// user's own "no" can't be told apart from that.
const ADMIN_HINT =
  "If Microsoft said that an administrator must approve Blades, ask the IT administrator of your school or organisation to do so first. You can also connect a personal account.";

function refusal(provider, error) {
  const name = PROVIDER_NAMES[provider];
  const refused = error === "access_denied" || error === "consent_required";
  const title = refused ? `${name} wasn't connected` : `Couldn't connect ${name}`;
  if (provider === "outlook") {
    const what = refused
      ? "Access wasn't allowed, so nothing was changed."
      : "Outlook reported a problem. Try connecting again.";
    return { title, message: `${what} ${ADMIN_HINT}` };
  }
  return {
    title,
    message: refused
      ? "You cancelled, so nothing was changed."
      : `${name} reported a problem. Try connecting again.`,
  };
}

/** Finishes connecting a calendar after Google or Outlook sends the user back. */
export default function CalendarCallback() {
  const { provider } = useParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const [problem, setProblem] = useState(null); // {title, message}
  const name = PROVIDER_NAMES[provider];

  useEffect(() => {
    // The code works only once. This guards against StrictMode's second effect run, and taking the
    // callback out of storage guards against a reload.
    if (started.current) return;
    started.current = true;

    async function finish() {
      const callback = takeCalendarCallback(provider);
      if (!callback) {
        navigate("/crew", { replace: true });
        return;
      }
      if (callback.error || !callback.code || !callback.state) {
        setProblem(refusal(provider, callback.error));
        return;
      }
      let connection;
      try {
        connection = await completeCalendar(provider, { code: callback.code, state: callback.state });
      } catch (err) {
        setProblem({ title: `Couldn't connect ${name}`, message: err.message });
        return;
      }
      if (connection.last_error) {
        // The calendar page shows the connection with the same reason and a way to try again.
        notifyError(`${name} is connected, but its first sync failed`, { message: connection.last_error });
      } else {
        notifySuccess(`${name} is connected.`);
      }
      navigate("/crew", { replace: true });
    }
    finish();
  }, [provider, name, navigate]);

  return (
    <Center style={{ minHeight: "100vh", padding: "2rem" }}>
      {problem ? (
        <Stack align="center" gap="md" style={{ maxWidth: 420 }} role="alert">
          <Title order={2} ta="center">{problem.title}</Title>
          <Text ta="center" c="dimmed">{problem.message}</Text>
          <Button onClick={() => navigate("/crew", { replace: true })}>Back to the calendar</Button>
        </Stack>
      ) : (
        <Stack align="center" gap="sm">
          <Loader aria-label="Loading" />
          <Text c="dimmed">Connecting {name ?? "your calendar"}…</Text>
        </Stack>
      )}
    </Center>
  );
}
