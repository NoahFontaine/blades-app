import { useState } from "react";
import { Badge, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";

function status({ connected, needs_reconnect }) {
  if (needs_reconnect) return { color: "orange", label: "Reconnect needed" };
  return connected
    ? { color: "teal", label: "Connected" }
    : { color: "gray", label: "Not connected" };
}

function syncedText({ configured, connected, needs_reconnect, last_synced_at }, intro, unavailable) {
  if (!configured) return unavailable;
  if (!connected && !needs_reconnect) return intro;
  if (!last_synced_at) return "Not synced yet";
  const when = new Date(last_synced_at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `Last synced ${when}`;
}

/**
 * The connections of one kind. Takes the result of useConnections, and texts: `intro` for a provider
 * that isn't connected, `unavailable` for one the server can't sync, `disconnectText` for the question.
 * `children(connection)` adds more to a provider's panel.
 */
export default function ConnectionsPanel({
  kind,
  intro,
  unavailable,
  disconnectText,
  children,
  names,
  connections,
  error,
  busy,
  syncing,
  retry,
  connect,
  sync,
  disconnect,
}) {
  const [toDisconnect, setToDisconnect] = useState(null);

  if (error) {
    return (
      <Group gap="xs" mb="sm">
        <Text size="xs" c="red">Couldn't load your {kind} connections. {error.message}</Text>
        <Button size="compact-xs" variant="subtle" onClick={retry}>Try again</Button>
      </Group>
    );
  }

  return (
    <>
      {connections
        // What a connected one brought in stays, also when the server can't sync it any more.
        .filter((c) => (c.configured || c.connected) && names[c.provider])
        .map((connection) => {
          const { provider, configured, connected, needs_reconnect, last_error } = connection;
          const name = names[provider];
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
                  <Text size="xs" c="dimmed">
                    {syncing.includes(provider) ? "Syncing…" : syncedText(connection, intro, unavailable)}
                  </Text>
                </Group>
                <Group gap={6}>
                  {configured && connected && !needs_reconnect && (
                    <Button
                      {...button("sync")}
                      disabled={busy !== null || syncing.length > 0}
                      variant="light"
                      onClick={() => sync(provider)}
                    >
                      Sync now
                    </Button>
                  )}
                  {configured && (!connected || needs_reconnect) && (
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
              {children(connection)}
            </Paper>
          );
        })}

      <Modal
        opened={toDisconnect !== null}
        onClose={() => busy === null && setToDisconnect(null)}
        title={`Disconnect ${names[toDisconnect] ?? ""}?`}
        centered
        radius="lg"
      >
        <Stack>
          <Text size="sm">{disconnectText}</Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="subtle" disabled={busy !== null} onClick={() => setToDisconnect(null)}>
              Cancel
            </Button>
            <Button
              color="red"
              loading={busy !== null}
              onClick={() => disconnect(toDisconnect, () => setToDisconnect(null))}
            >
              Disconnect
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
