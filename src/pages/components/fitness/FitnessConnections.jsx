import { Button, Group, Modal, Stack, Switch, Text } from "@mantine/core";
import { useLocation, useNavigate } from "react-router-dom";
import { formatPlainDate } from "../../../lib/dates";
import { FITNESS_NAMES } from "../../../lib/providers";
import { sportLabel } from "../../../lib/workouts";
import ConnectionsPanel from "../connections/ConnectionsPanel";
import HiddenList from "../connections/HiddenList";

const WHAT_IS_SHARED =
  "They see the date, sport or activity, duration and distance, and which device or app it came from. Heart rate, strain, sleep and recovery are never shared, and Blades doesn't store them. You can turn this off at any time.";

const describeWorkout = (workout) =>
  `${sportLabel(workout)}, ${formatPlainDate(workout.date)}, ${workout.duration} min`;

/** Asks once, right after connecting. Only the user's own click turns sharing on. */
function SharingOffer({ connections, onShare }) {
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const connection = connections.find((c) => c.provider === state?.connected);
  const name = FITNESS_NAMES[connection?.provider];
  const close = () => navigate(pathname, { replace: true, state: null });
  return (
    <Modal
      opened={Boolean(connection?.connected && !connection.shared)}
      onClose={close}
      title={`Share your ${name} workouts?`}
      centered
      radius="lg"
    >
      <Stack>
        <Text size="sm">
          Only you can see your {name} workouts now. You can share them with your squad and coaches.{" "}
          {WHAT_IS_SHARED}
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="subtle" onClick={close}>Keep them private</Button>
          <Button
            onClick={() => {
              close();
              onShare(connection.provider);
            }}
          >
            Share them
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** `connections` is the result of useConnections, and `hidden` that of useHidden. */
export default function FitnessConnections({ connections, hidden, onShare }) {
  return (
    <>
      <ConnectionsPanel
        {...connections}
        kind="fitness"
        intro="Adds your workouts automatically. Only you see them, unless you choose to share them. Blades shows the last 90 days, and loses them if it can't sync for a week. Workouts you add by hand are kept."
        unavailable="New workouts can't be synced at the moment"
        disconnectText="Its workouts will be removed from Blades, for your squad too. They stay in your account there, and Blades loses its access to it. Your sharing choice and hidden workouts are forgotten too."
      >
        {({ provider, connected, shared }) =>
          connected && (
            <>
              <Switch
                mt={8}
                size="xs"
                label={`Share my ${FITNESS_NAMES[provider]} workouts with my squad and coaches`}
                description={WHAT_IS_SHARED}
                checked={shared === true}
                disabled={connections.busy !== null}
                onChange={(e) => onShare(provider, e.currentTarget.checked)}
              />
              <HiddenList
                hidden={hidden}
                provider={provider}
                title="Hidden workouts"
                describe={describeWorkout}
              />
            </>
          )
        }
      </ConnectionsPanel>
      <SharingOffer
        connections={connections.connections}
        onShare={(provider) => onShare(provider, true)}
      />
    </>
  );
}
