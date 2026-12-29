import { describeWhen } from "../../../lib/calendarEvents";
import ConnectionsPanel from "../connections/ConnectionsPanel";
import HiddenList from "../connections/HiddenList";

/** `connections` is the result of useConnections, and `hidden` that of useHidden. */
export default function CalendarConnections({ connections, hidden }) {
  return (
    <ConnectionsPanel
      {...connections}
      kind="calendar"
      intro="Shows your busy times here. Nothing is written to your calendar."
      unavailable="New times can't be synced at the moment"
      disconnectText="Its busy times will be removed from Blades. Your own calendar isn't changed. Its hidden times are forgotten too, so they would show again after reconnecting."
    >
      {({ provider, connected }) =>
        connected && (
          <HiddenList hidden={hidden} provider={provider} title="Hidden times" describe={describeWhen} />
        )
      }
    </ConnectionsPanel>
  );
}
