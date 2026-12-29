import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Group, Loader, Modal, ScrollArea, Stack, Text, TextInput } from "@mantine/core";
import { listUsers, setUserRole } from "../../../api";
import { notifyError, notifySuccess } from "../../../lib/notify";
import { squadColor } from "../../../lib/squads";
import { useProfile } from "../../../profileContext";
import LoadError from "../LoadError";

function MemberList({ onBusyChange }) {
  const { profile } = useProfile();
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [toConfirm, setToConfirm] = useState(null); // unverified member about to become a coach

  const load = useCallback(async () => {
    setError(null);
    try {
      setMembers(await listUsers());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function changeRole(member, role) {
    setSavingId(member.id);
    onBusyChange(true);
    try {
      const updated = await setUserRole(member.id, role);
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      notifySuccess(`${updated.name} is now ${role === "coach" ? "a coach" : "an athlete"}.`);
    } catch (err) {
      notifyError(`Couldn't change ${member.name}'s role`, err);
    } finally {
      setSavingId(null);
      onBusyChange(false);
      setToConfirm(null);
    }
  }

  function toggleCoach(member) {
    if (member.role === "coach") changeRole(member, "athlete");
    else if (member.email_verified === true) changeRole(member, "coach");
    else setToConfirm(member);
  }

  if (error) return <LoadError title="Couldn't load members" message={error.message} onRetry={load} />;
  if (!members) return <Loader size="sm" />;

  const term = search.trim().toLowerCase();
  const shown = members
    .filter((m) => `${m.name} ${m.email ?? ""}`.toLowerCase().includes(term))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Stack gap="sm">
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
          {shown.map((m) => {
            const coach = m.role === "coach";
            return (
              <Group key={m.id} justify="space-between" wrap="nowrap">
                <div style={{ minWidth: 0 }}>
                  <Group gap={6}>
                    <Text size="sm" fw={600}>{m.name}</Text>
                    {m.squad && (
                      <Badge size="xs" variant="light" color={squadColor(m.squad)}>{m.squad}</Badge>
                    )}
                    {coach && <Badge size="xs" color="grape">Coach</Badge>}
                  </Group>
                  <Group gap={6} wrap="nowrap">
                    <Text size="xs" c="dimmed" truncate>{m.email || "No email"}</Text>
                    <Text size="xs" c={m.email_verified ? "teal" : "orange"} style={{ flexShrink: 0 }}>
                      {m.email_verified ? "Verified" : "Not verified"}
                    </Text>
                  </Group>
                </div>
                {m.id === profile.id ? (
                  <Text size="xs" c="dimmed">You</Text>
                ) : (
                  <Button
                    size="compact-xs"
                    variant="light"
                    color={coach ? "gray" : "grape"}
                    style={{ flexShrink: 0 }}
                    loading={savingId === m.id}
                    disabled={savingId !== null}
                    onClick={() => toggleCoach(m)}
                  >
                    {coach ? "Remove coach" : "Make coach"}
                  </Button>
                )}
              </Group>
            );
          })}
        </Stack>
      </ScrollArea.Autosize>
      <Modal
        opened={toConfirm !== null}
        onClose={() => savingId === null && setToConfirm(null)}
        title="This email isn't verified"
        centered
        radius="lg"
      >
        {toConfirm && (
          <Stack>
            <Text size="sm">
              {toConfirm.email
                ? `Nobody has confirmed that ${toConfirm.email} belongs to ${toConfirm.name}.`
                : `${toConfirm.name} has no email address on their account.`}{" "}
              Anyone can sign up with someone else's name or email. A coach can see every squad's data
              and make other coaches, so check with them in person first.
            </Text>
            <Group justify="flex-end" gap="sm">
              <Button variant="subtle" disabled={savingId !== null} onClick={() => setToConfirm(null)}>
                Cancel
              </Button>
              <Button
                color="orange"
                loading={savingId !== null}
                onClick={() => changeRole(toConfirm, "coach")}
              >
                Make coach anyway
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}

export default function ManageMembers({ opened, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal opened={opened} onClose={() => !busy && onClose()} title="Manage members" centered radius="lg" size={520}>
      <MemberList onBusyChange={setBusy} />
    </Modal>
  );
}
