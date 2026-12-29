import { useState } from "react";
import { Avatar, Badge, Box, Button, Group, Modal, Text, rem } from "@mantine/core";
import { useAuth } from "../../../authContext";
import { notifyError, notifySuccess } from "../../../lib/notify";
import { SQUADS, squadColor } from "../../../lib/squads";
import { useProfile } from "../../../profileContext";

export default function ProfileModal({ opened, onClose, initials }) {
  const { user, signout, resendVerification, refreshVerification } = useAuth();
  const { profile, isCoach, updateSquad } = useProfile();
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);

  async function chooseSquad(squad) {
    if (squad === profile.squad) return;
    setSaving(true);
    try {
      await updateSquad(squad);
    } catch (err) {
      notifyError("Couldn't save your squad", err);
    } finally {
      setSaving(false);
    }
  }

  async function resend() {
    setChecking(true);
    try {
      await resendVerification();
      notifySuccess(`Verification email sent to ${user.email}.`);
    } catch (err) {
      notifyError("Couldn't send the email", err);
    } finally {
      setChecking(false);
    }
  }

  async function checkVerified() {
    setChecking(true);
    try {
      if (await refreshVerification()) notifySuccess("Email verified.");
      else notifyError("Not verified yet", { message: "Open the link in the email we sent you first." });
    } catch (err) {
      notifyError("Couldn't check your email status", err);
    } finally {
      setChecking(false);
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title="Profile" centered radius="lg" size={580}>
      <Group align="center" mb="md" gap="sm" wrap="nowrap">
        <Avatar radius="xl" size={56} color="teal" style={{ fontSize: rem(20), fontWeight: 600 }}>
          {initials}
        </Avatar>
        <Box style={{ flex: 1 }}>
          <Group gap={8}>
            <Text fw={600}>{profile.name || "No display name"}</Text>
            <Badge size="sm" variant="light" color={isCoach ? "grape" : "gray"}>
              {isCoach ? "Coach" : "Athlete"}
            </Badge>
          </Group>
          <Text size="sm" c="dimmed">{profile.email || "No email"}</Text>
          {user?.email && !user.emailVerified && (
            <Group gap={6} mt={4}>
              <Text size="xs" c="orange">Email not verified</Text>
              <Button size="compact-xs" variant="subtle" disabled={checking} onClick={resend}>
                Send email again
              </Button>
              <Button size="compact-xs" variant="subtle" disabled={checking} onClick={checkVerified}>
                I've verified it
              </Button>
            </Group>
          )}
          <Group gap={6} mt={8} role="group" aria-label="Squad">
            {[...SQUADS, null].map((squad) => {
              const active = profile.squad === squad;
              return (
                <Button
                  key={squad ?? "None"}
                  size="compact-xs"
                  radius="xl"
                  variant={active ? "filled" : "outline"}
                  color={squadColor(squad)}
                  px={10}
                  aria-pressed={active}
                  disabled={saving}
                  onClick={() => chooseSquad(squad)}
                  style={{ fontSize: 10, fontWeight: 600, height: 26, minWidth: 40 }}
                >
                  {squad ?? "None"}
                </Button>
              );
            })}
          </Group>
        </Box>
      </Group>
      <Button variant="light" color="red" fullWidth onClick={signout}>
        Sign out
      </Button>
    </Modal>
  );
}
