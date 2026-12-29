import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";
import { connectCalendar, disconnectCalendar, listConnections, syncCalendar } from "../../../api";
import { PROVIDER_NAMES } from "../../../lib/calendarCallback";
import { goToSite } from "../../../lib/navigation";
import { notifyError } from "../../../lib/notify";

function status({ connected, needs_reconnect }) {
  if (needs_reconnect) return { color: "orange", label: "Reconnect needed" };
  return connected
    ? { color: "teal", label: "Connected" }
    : { color: "gray", label: "Not connected" };
}

function syncedText({ connected, needs_reconnect, last_synced_at }) {
  if (!connected && !needs_reconnect) {
    return "Shows your busy times here. Nothing is written to your calendar.";
  }
  if (!last_synced_at) return "Not synced yet";
  const when = new Date(last_synced_at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `Last synced ${when}`;
}

/** `onEventsChanged` is called when a sync or disconnect may have changed the calendar. */
export default function Connections({ onEventsChanged }) {
  const [connections, setConnections] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // for example "google/sync"
  const [toDisconnect, setToDisconnect] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setConnections(await listConnections());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function run(provider, action, work) {
    setBusy(`${provider}/${action}`);
    try {
      await work();
    } catch (err) {
      notifyError(`Couldn't ${action} ${PROVIDER_NAMES[provider]}`, err);
      load(); // the connection itself may have changed, for example to "reconnect needed"
    } finally {
      setBusy(null);
    }
  }

  const connect = (provider) =>
    run(provider, "connect", async () => goToSite((await connectCalendar(provider)).connect_url));

  const sync = (provider) =>
    run(provider, "sync", async () => {
      const updated = await syncCalendar(provider);
      setConnections((list) => list.map((c) => (c.provider === provider ? updated : c)));
      onEventsChanged();
    });

  const disconnect = (provider) =>
    run(provider, "disconnect", async () => {
      await disconnectCalendar(provider);
      setToDisconnect(null);
      onEventsChanged();
      await load();
    });

  if (error) {
    return (
      <Group gap="xs" mb="sm">
        <Text size="xs" c="red">Couldn't load your calendar connections. {error.message}</Text>
        <Button size="compact-xs" variant="subtle" onClick={load}>Try again</Button>
      </Group>
    );
  }

  return (
    <>
      {connections
        .filter((c) => c.configured && PROVIDER_NAMES[c.provider])
        .map((connection) => {
          const { provider, connected, needs_reconnect, last_error } = connection;
          const name = PROVIDER_NAMES[provider];
          const { color, label } = status(connection);
          const button = (action) => ({
            size: "compact-xs",
            disabled: busy !== null,
            loading: busy === `${provider}/${action}`,
          });
          return (
            <Paper key={provider} withBorder radius="md" p="xs" mb="sm" role="group" aria-label={name}>
              <Group justify="space-between" gap="xs">
                <Group gap="xs">
                  <Text size="sm" fw={600}>{name}</Text>
                  <Badge size="xs" radius="sm" variant="light" color={color}>{label}</Badge>
                  <Text size="xs" c="dimmed">{syncedText(connection)}</Text>
                </Group>
                <Group gap={6}>
                  {connected && !needs_reconnect ? (
                    <Button {...button("sync")} variant="light" onClick={() => sync(provider)}>
                      Sync now
                    </Button>
                  ) : (
                    <Button {...button("connect")} variant="light" onClick={() => connect(provider)}>
                      {needs_reconnect ? "Reconnect" : "Connect"}
                    </Button>
                  )}
                  {(connected || needs_reconnect) && (
                    <Button
                      {...button("disconnect")}
                      variant="subtle"
                      color="red"
                      onClick={() => setToDisconnect(provider)}
                    >
                      Disconnect
                    </Button>
                  )}
                </Group>
              </Group>
              {last_error && (
                <Text size="xs" c="red" mt={4}>{last_error}</Text>
              )}
            </Paper>
          );
        })}

      <Modal
        opened={toDisconnect !== null}
        onClose={() => busy === null && setToDisconnect(null)}
        title={`Disconnect ${PROVIDER_NAMES[toDisconnect] ?? ""}?`}
        centered
        radius="lg"
      >
        <Stack>
          <Text size="sm">
            Its busy times will be removed from Blades. Your own calendar isn't changed.
          </Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="subtle" disabled={busy !== null} onClick={() => setToDisconnect(null)}>
              Cancel
            </Button>
            <Button color="red" loading={busy !== null} onClick={() => disconnect(toDisconnect)}>
              Disconnect
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
