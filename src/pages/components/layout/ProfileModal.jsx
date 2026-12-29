import { useState } from "react";
import { Avatar, Badge, Box, Button, Group, Modal, Text, TextInput, rem } from "@mantine/core";
import { useAuth } from "../../../authContext";
import { NAME_MAX } from "../../../lib/names";
import { notifyError } from "../../../lib/notify";
import { SQUADS, squadColor } from "../../../lib/squads";
import { useProfile } from "../../../profileContext";
import VerifyEmail from "../VerifyEmail";

export default function ProfileModal({ opened, onClose, initials }) {
  const { signout } = useAuth();
  const { profile, isCoach, updateProfile } = useProfile();
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState(null); // null while not editing

  function close() {
    if (saving) return;
    setNewName(null);
    onClose();
  }

  async function save(changes, failure) {
    setSaving(true);
    try {
      await updateProfile(changes);
      return true;
    } catch (err) {
      notifyError(failure, err);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveName(event) {
    event.preventDefault();
    if (await save({ name: newName.trim() }, "Couldn't save your name")) setNewName(null);
  }

  function chooseSquad(squad) {
    if (squad !== profile.squad) save({ squad }, "Couldn't save your squad");
  }

  return (
    <Modal opened={opened} onClose={close} title="Profile" centered radius="lg" size={580}>
      <Group align="center" mb="md" gap="sm" wrap="nowrap">
        <Avatar radius="xl" size={56} color="teal" style={{ fontSize: rem(20), fontWeight: 600 }}>
          {initials}
        </Avatar>
        <Box style={{ flex: 1 }}>
          <Group gap={8}>
            {newName === null ? (
              <>
                <Text fw={600} style={{ overflowWrap: "anywhere" }}>{profile.name || "No display name"}</Text>
                <Button size="compact-xs" variant="subtle" onClick={() => setNewName(profile.name || "")}>
                  Edit name
                </Button>
              </>
            ) : (
              <form onSubmit={saveName}>
                <Group gap={6}>
                  <TextInput
                    size="xs"
                    aria-label="Name"
                    maxLength={NAME_MAX}
                    value={newName}
                    onChange={(e) => setNewName(e.currentTarget.value)}
                    disabled={saving}
                    autoFocus
                  />
                  <Button size="compact-xs" type="submit" loading={saving} disabled={!newName.trim()}>
                    Save
                  </Button>
                  <Button size="compact-xs" variant="subtle" disabled={saving} onClick={() => setNewName(null)}>
                    Cancel
                  </Button>
                </Group>
              </form>
            )}
            <Badge size="sm" variant="light" color={isCoach ? "grape" : "gray"}>
              {isCoach ? "Coach" : "Athlete"}
            </Badge>
          </Group>
          <Text size="sm" c="dimmed">{profile.email || "No email"}</Text>
          {profile.email && !profile.email_verified && (
            <Group gap={6} mt={4}>
              <Text size="xs" c="orange">Email not verified</Text>
              <VerifyEmail />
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
