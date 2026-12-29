import { useEffect, useRef, useState } from "react";
import { Button, Center, Loader, Stack, Text, Title } from "@mantine/core";
import { useNavigate, useParams } from "react-router-dom";
import { CALENDARS, FITNESS } from "../connectionKinds";
import { notifyError, notifySuccess } from "../lib/notify";
import { takeProviderCallback } from "../lib/providerCallback";

const KINDS = { calendar: CALENDARS, fitness: FITNESS };

// Outlook also answers "access_denied" when an administrator has to approve the app, so the
// user's own "no" can't be told apart from that.
const ADMIN_HINT =
  "If Microsoft said that an administrator must approve Blades, ask the IT administrator of your school or organisation to do so first. You can also connect a personal account.";

function refusal(provider, name, error) {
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

/** Finishes connecting a provider after it sends the user back. `kind` is "calendar" or "fitness". */
export default function ConnectionCallback({ kind }) {
  const { provider } = useParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const [problem, setProblem] = useState(null); // {title, message}
  const { names, complete, home, homeLabel } = KINDS[kind];
  const name = names[provider];

  useEffect(() => {
    // The code works only once. This guards against StrictMode's second effect run, and taking the
    // callback out of storage guards against a reload.
    if (started.current) return;
    started.current = true;

    async function finish() {
      const callback = takeProviderCallback(kind, provider);
      if (!callback) {
        navigate(home, { replace: true });
        return;
      }
      if (callback.error || !callback.code || !callback.state) {
        setProblem(refusal(provider, name, callback.error));
        return;
      }
      let connection;
      try {
        connection = await complete(provider, { code: callback.code, state: callback.state });
      } catch (err) {
        setProblem({ title: `Couldn't connect ${name}`, message: err.message });
        return;
      }
      if (connection.last_error) {
        // That page shows the connection with the same reason and a way to try again.
        notifyError(`${name} is connected, but its first sync failed`, { message: connection.last_error });
      } else {
        notifySuccess(`${name} is connected.`);
      }
      navigate(home, { replace: true, state: { connected: provider } }); // see SharingOffer
    }
    finish();
  }, [kind, provider, name, complete, home, navigate]);

  return (
    <Center style={{ minHeight: "100vh", padding: "2rem" }}>
      {problem ? (
        <Stack align="center" gap="md" style={{ maxWidth: 420 }} role="alert">
          <Title order={2} ta="center">{problem.title}</Title>
          <Text ta="center" c="dimmed">{problem.message}</Text>
          <Button onClick={() => navigate(home, { replace: true })}>{homeLabel}</Button>
        </Stack>
      ) : (
        <Stack align="center" gap="sm">
          <Loader aria-label="Loading" />
          <Text c="dimmed">Connecting {name ?? "your account"}…</Text>
        </Stack>
      )}
    </Center>
  );
}
