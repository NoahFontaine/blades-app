import { useState } from "react";
import { Button, Center, Divider, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useAuth } from "../authContext";
import { useProfile } from "../profileContext";
import VerifyEmail from "./components/VerifyEmail";

function problemWith(err) {
  if (err.status === 403) return "That invite code isn't right. Check it with your coach and try again.";
  if (err.status === 429) return "Too many wrong codes. Wait an hour, then try again.";
  return err.message;
}

/** Shown instead of every page until the user has joined the club. */
export default function JoinClub() {
  const { signout } = useAuth();
  const { profile, join } = useProfile();
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setJoining(true);
    setError(null);
    try {
      await join(code.trim()); // on success the page the user wanted replaces this one
    } catch (err) {
      setError(problemWith(err));
    } finally {
      setJoining(false);
    }
  }

  return (
    <Center style={{ minHeight: "100vh", padding: "2rem" }}>
      <Paper radius="lg" p="lg" withBorder style={{ width: 420 }}>
        <form onSubmit={submit}>
          <Stack>
            <Title order={2} ta="center">Enter your invite code</Title>
            <Text ta="center" c="dimmed" size="sm">
              Blades is for club members. Ask your coach for the code.
            </Text>
            <TextInput
              label="Invite code"
              placeholder="XXXXX-XXXXX"
              value={code}
              onChange={(e) => setCode(e.currentTarget.value)}
              error={error}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
            />
            <Button type="submit" loading={joining} disabled={!code.trim()}>
              Join
            </Button>
            {profile.email && !profile.email_verified && (
              <>
                <Divider />
                <Text size="xs" c="dimmed">
                  Are you one of the club's listed coaches? You don't need a code once {profile.email} is
                  verified.
                </Text>
                <VerifyEmail />
              </>
            )}
            <Text size="xs" c="dimmed" ta="center">
              Signed in as {profile.email || profile.name}
            </Text>
            <Button variant="subtle" color="red" disabled={joining} onClick={signout}>
              Sign out
            </Button>
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}
