import { useState } from "react";
import { Alert, Button, Center, Group, Image, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconBarbell, IconCalendar, IconUsers } from "@tabler/icons-react";
import { useAuth } from "../authContext";
import { SQUADS, squadColor } from "../lib/squads";
import { useProfile } from "../profileContext";

const FEATURES = [
  {
    icon: <IconBarbell size={20} aria-hidden />,
    title: "Log your training",
    text: "Add your workouts and follow your hours, distance and intensity over time.",
  },
  {
    icon: <IconCalendar size={20} aria-hidden />,
    title: "Share when you're free",
    text: "Add your events to the calendar. Everyone else only sees that you're busy, never why.",
  },
  {
    icon: <IconUsers size={20} aria-hidden />,
    title: "Train as a squad",
    text: "See your squad's workouts, and find a time that suits everyone.",
  },
];

/** Shown once to a new member, before any page: what Blades is, and which squad they are in. */
export default function Welcome() {
  const { signout } = useAuth();
  const { profile, isCoach, updateProfile } = useProfile();
  const [squad, setSquad] = useState(profile.squad ?? undefined); // undefined until chosen, null for no squad
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const firstName = profile.name?.trim().split(/\s+/)[0];

  async function start() {
    setSaving(true);
    setError(null);
    try {
      await updateProfile({ squad }); // on success the page the user wanted replaces this one
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const choice = (value, label) => (
    <Button
      key={label}
      variant={squad === value ? "filled" : "outline"}
      color={squadColor(value)}
      aria-pressed={squad === value}
      disabled={saving}
      onClick={() => setSquad(value)}
    >
      {label}
    </Button>
  );

  return (
    <Center style={{ minHeight: "100vh", padding: "1rem" }}>
      <Paper radius="lg" p="lg" withBorder style={{ width: "100%", maxWidth: 520 }}>
        <Stack gap="lg">
          <Stack gap={4} align="center">
            <Image src="/martlet_icon_transparent.png" alt="" w={88} h={88} />
            <Title order={2} ta="center" style={{ overflowWrap: "anywhere" }}>
              Welcome to Blades{firstName ? `, ${firstName}` : ""}
            </Title>
            <Text ta="center" c="dimmed" size="sm">
              Your rowing club's training and calendars, in one place.
            </Text>
          </Stack>

          <Stack gap="sm">
            {FEATURES.map(({ icon, title, text }) => (
              <Group key={title} wrap="nowrap" align="flex-start" gap="sm">
                <ThemeIcon variant="light" size={36}>{icon}</ThemeIcon>
                <div>
                  <Text fw={600} size="sm">{title}</Text>
                  <Text size="sm" c="dimmed">{text}</Text>
                </div>
              </Group>
            ))}
          </Stack>

          <Stack gap="xs">
            <Title order={4}>Which squad are you in?</Title>
            <Text size="sm" c="dimmed">
              {isCoach
                ? "As a coach you can see every squad, so you only need one if you also row in it."
                : "Your squad is your team. Its members and the coaches can see the workouts you log."}
            </Text>
            <Group gap="xs" role="group" aria-label="Squad">
              {SQUADS.map((name) => choice(name, name))}
              {choice(null, "No squad for now")}
            </Group>
            <Text size="xs" c="dimmed">
              You can change this at any time: open the Crew or Workouts page, click your initials at the top
              right, then Profile.
            </Text>
          </Stack>

          {error && (
            <Alert color="red" radius="md" title="Couldn't save your squad">
              {error}
            </Alert>
          )}
          <Button onClick={start} loading={saving} disabled={squad === undefined}>
            Get started
          </Button>
          <Button variant="subtle" color="red" disabled={saving} onClick={signout}>
            Sign out
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
