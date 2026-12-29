import { useState } from "react";
import { Button, Group, ScrollArea, Stack, Text } from "@mantine/core";
import { describeWhen } from "../../../lib/calendarEvents";

/** The hidden times of one calendar. Shows nothing when there are none. */
export default function HiddenTimes({ times, restoring, onRestore }) {
  const [open, setOpen] = useState(false);
  if (times.length === 0) return null;
  return (
    <>
      <Button
        size="compact-xs"
        variant="subtle"
        color="gray"
        mt={4}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Hidden times ({times.length}) {open ? "▴" : "▾"}
      </Button>
      {open && (
        <ScrollArea.Autosize mah={180} type="auto">
          <Stack gap={4} mt={4} pr="sm" role="list" aria-label="Hidden times">
            {times.map((time) => (
              <Group key={time.id} justify="space-between" gap="xs" wrap="nowrap" role="listitem">
                <Text size="xs">{describeWhen(time)}</Text>
                <Button
                  size="compact-xs"
                  variant="light"
                  aria-label={`Restore ${describeWhen(time)}`}
                  loading={restoring === time.id}
                  disabled={restoring !== null}
                  onClick={() => onRestore(time.id)}
                >
                  Restore
                </Button>
              </Group>
            ))}
          </Stack>
        </ScrollArea.Autosize>
      )}
    </>
  );
}
