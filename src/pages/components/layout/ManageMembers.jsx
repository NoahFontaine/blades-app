import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Code,
  Group,
  Loader,
  Modal,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { getInvite, listUsers, removeMember, rotateInvite, setUserRole } from "../../../api";
import { notifyError, notifySuccess } from "../../../lib/notify";
import { squadColor } from "../../../lib/squads";
import { useProfile } from "../../../profileContext";
import ConfirmDialog from "../ConfirmDialog";
import LoadError from "../LoadError";

async function copy(code) {
  try {
    await navigator.clipboard.writeText(code);
    notifySuccess("Invite code copied.");
  } catch {
    notifyError("Couldn't copy the code", { message: "Select it and copy it by hand." });
  }
}

function MemberRow({ member, isMe, saving, disabled, onToggleCoach, onRemove }) {
  const coach = member.role === "coach";
  return (
    <Group justify="space-between" wrap="nowrap" role="group" aria-label={member.name}>
      <div style={{ minWidth: 0 }}>
        <Group gap={6}>
          <Text size="sm" fw={600}>{member.name}</Text>
          {member.squad && (
            <Badge size="xs" variant="light" color={squadColor(member.squad)}>{member.squad}</Badge>
          )}
          {coach && <Badge size="xs" color="grape">Coach</Badge>}
        </Group>
        <Group gap={6} wrap="nowrap">
          <Text size="xs" c="dimmed" truncate>{member.email || "No email"}</Text>
          <Text size="xs" c={member.email_verified ? "teal" : "orange"} style={{ flexShrink: 0 }}>
            {member.email_verified ? "Verified" : "Not verified"}
          </Text>
        </Group>
      </div>
      {isMe ? (
        <Text size="xs" c="dimmed">You</Text>
      ) : (
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          <Button
            size="compact-xs"
            variant="light"
            color={coach ? "gray" : "grape"}
            loading={saving}
            disabled={disabled}
            onClick={onToggleCoach}
          >
            {coach ? "Remove coach" : "Make coach"}
          </Button>
          <Button size="compact-xs" variant="subtle" color="red" disabled={disabled} onClick={onRemove}>
            Remove from club
          </Button>
        </Group>
      )}
    </Group>
  );
}

/** `onLockChange(locked)` tells the surrounding dialog when it must stay open. */
function MemberArea({ onLockChange }) {
  const { profile } = useProfile();
  const [members, setMembers] = useState(null);
  const [code, setCode] = useState(null);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState(null);
  // What is being asked: {type: "promote" | "remove" | "replace" | "suggest-replace", member?}
  const [question, setQuestion] = useState(null);

  const locked = savingId !== null || question !== null;
  useEffect(() => {
    onLockChange(locked);
    return () => onLockChange(false);
  }, [locked, onLockChange]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [users, invite] = await Promise.all([listUsers(), getInvite()]);
      setMembers(users);
      setCode(invite.code);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function changeRole(member, role) {
    const updated = await setUserRole(member.id, role);
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    notifySuccess(`${updated.name} is now ${role === "coach" ? "a coach" : "an athlete"}.`);
  }

  async function toggleCoach(member) {
    const promoting = member.role !== "coach";
    if (promoting && member.email_verified !== true) {
      setQuestion({ type: "promote", member });
      return;
    }
    setSavingId(member.id);
    try {
      await changeRole(member, promoting ? "coach" : "athlete");
    } catch (err) {
      notifyError(`Couldn't change ${member.name}'s role`, err);
    } finally {
      setSavingId(null);
    }
  }

  async function replaceCode() {
    setCode((await rotateInvite()).code);
    setQuestion(null);
    notifySuccess("The invite code was replaced.");
  }

  if (error) return <LoadError title="Couldn't load members" message={error.message} onRetry={load} />;
  if (!members) return <Loader size="sm" />;

  const term = search.trim().toLowerCase();
  const shown = members
    .filter((m) => `${m.name} ${m.email ?? ""}`.toLowerCase().includes(term))
    .sort((a, b) => a.name.localeCompare(b.name));
  const member = question?.member;
  const close = () => setQuestion(null);

  return (
    <Stack gap="sm">
      <Paper withBorder radius="md" p="sm">
        <Group justify="space-between">
          <div>
            <Text size="xs" c="dimmed">Invite code for new members</Text>
            <Code fz="lg" fw={600}>{code}</Code>
          </div>
          <Group gap={6}>
            <Button size="compact-sm" variant="light" onClick={() => copy(code)}>
              Copy
            </Button>
            <Button
              size="compact-sm"
              variant="subtle"
              color="red"
              onClick={() => setQuestion({ type: "replace" })}
            >
              Replace code
            </Button>
          </Group>
        </Group>
      </Paper>
      <Text size="sm" c="dimmed">
        Coaches can see every squad and can make other members coaches.
      </Text>
      <TextInput
        aria-label="Search members"
        placeholder="Search by name or email"
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <ScrollArea.Autosize mah={400}>
        <Stack gap="xs" pr="sm">
          {shown.length === 0 && <Text size="sm" c="dimmed">No members found.</Text>}
          {shown.map((m) => (
            <MemberRow
              key={m.id}
              member={m}
              isMe={m.id === profile.id}
              saving={savingId === m.id}
              disabled={locked}
              onToggleCoach={() => toggleCoach(m)}
              onRemove={() => setQuestion({ type: "remove", member: m })}
            />
          ))}
        </Stack>
      </ScrollArea.Autosize>

      {question?.type === "promote" && (
        <ConfirmDialog
          title="This email isn't verified"
          confirmLabel="Make coach anyway"
          color="orange"
          onClose={close}
          onConfirm={async () => {
            await changeRole(member, "coach");
            close();
          }}
        >
          {member.email
            ? `Nobody has confirmed that ${member.email} belongs to ${member.name}.`
            : `${member.name} has no email address on their account.`}{" "}
          Anyone can sign up with someone else's name or email. A coach can see every squad's data and
          make other coaches, so check with them in person first.
        </ConfirmDialog>
      )}
      {question?.type === "remove" && (
        <ConfirmDialog
          title={`Remove ${member.name}?`}
          confirmLabel="Remove from club"
          onClose={close}
          onConfirm={async () => {
            try {
              await removeMember(member.id);
            } catch (err) {
              if (err.status !== 404) throw err; // already removed, for example by another coach
            }
            setMembers((prev) => prev.filter((m) => m.id !== member.id));
            setQuestion({ type: "suggest-replace", member });
          }}
        >
          This removes {member.email || "a member without an email address"} from the club. They lose
          access to Blades, their squad and any coach role, and their calendar connections are deleted
          with the synced events. Their workouts and own events are kept, and come back if they join
          again.
        </ConfirmDialog>
      )}
      {question?.type === "suggest-replace" && (
        <ConfirmDialog
          title={`${member.name} was removed`}
          confirmLabel="Replace code"
          cancelLabel="Keep code"
          onClose={close}
          onConfirm={replaceCode}
        >
          They can join again if they still know the invite code. Replace it? You'll have to give the new
          code to anyone who hasn't joined yet.
        </ConfirmDialog>
      )}
      {question?.type === "replace" && (
        <ConfirmDialog
          title="Replace the invite code?"
          confirmLabel="Replace code"
          onClose={close}
          onConfirm={replaceCode}
        >
          The old code stops working at once. Current members keep their access.
        </ConfirmDialog>
      )}
    </Stack>
  );
}

export default function ManageMembers({ opened, onClose }) {
  const [locked, setLocked] = useState(false);
  return (
    <Modal
      opened={opened}
      onClose={() => !locked && onClose()}
      title="Manage members"
      centered
      radius="lg"
      size={600}
    >
      <MemberArea onLockChange={setLocked} />
    </Modal>
  );
}
