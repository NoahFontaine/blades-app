import { useEffect, useState } from "react";
import { Button, Center, Group, Loader, Stack, Text, Title } from "@mantine/core";
import { Navigate } from "react-router-dom";
import { useAuth } from "./authContext";
import { pendingCallbackPath } from "./lib/calendarCallback";
import { useProfile } from "./profileContext";

function LoadingScreen() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Center style={{ minHeight: "100vh" }}>
      <Stack align="center" gap="sm">
        <Loader aria-label="Loading" />
        {slow && (
          <Text size="sm" c="dimmed">
            Still loading. The server can take a minute to wake up.
          </Text>
        )}
      </Stack>
    </Center>
  );
}

function RetryScreen() {
  const { signout } = useAuth();
  const { error, retry } = useProfile();
  return (
    <Center style={{ minHeight: "100vh", padding: "2rem" }}>
      <Stack align="center" gap="md" style={{ maxWidth: 420 }} role="alert">
        <Title order={2} ta="center">Couldn't load your profile</Title>
        <Text ta="center" c="dimmed">{error.message}</Text>
        <Group>
          <Button onClick={retry}>Try again</Button>
          <Button variant="subtle" color="red" onClick={signout}>Sign out</Button>
        </Group>
      </Stack>
    </Center>
  );
}

/** Shows its children only to a signed-in user whose Blades profile has loaded. */
export function RequireAuth({ children }) {
  const { user, initializing } = useAuth();
  const { status } = useProfile();
  if (initializing) return <LoadingScreen />;
  if (!user) return <Navigate to="/signin" replace />;
  if (status === "error") return <RetryScreen />;
  if (status === "loading") return <LoadingScreen />;
  return children;
}

/** For the sign-in page: signed-in users go to /home, or finish connecting a calendar. */
export function SignedOutOnly({ children }) {
  const { user, initializing } = useAuth();
  if (initializing) return <LoadingScreen />;
  if (user) return <Navigate to={pendingCallbackPath() ?? "/home"} replace />;
  return children;
}
