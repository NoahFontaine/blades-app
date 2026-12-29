import { useState } from "react";
import { Button, Group, ScrollArea, Stack, Text } from "@mantine/core";

/**
 * What the user removed from one connection, with Restore. Shows nothing when there is nothing.
 * `hidden` is the result of useHidden, `title` for example "Hidden times".
 */
export default function HiddenList({ hidden, provider, title, describe }) {
  const [open, setOpen] = useState(false);
  if (hidden.error) {
    return (
      <Group gap="xs" mt={4}>
        <Text size="xs" c="red">
          Couldn't load your {title.toLowerCase()}. {hidden.error.message}
        </Text>
        <Button size="compact-xs" variant="subtle" onClick={hidden.reload}>Try again</Button>
      </Group>
    );
  }
  const items = hidden.items.filter((item) => item.provider === provider);
  if (items.length === 0) return null;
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
        {title} ({items.length}) {open ? "▴" : "▾"}
      </Button>
      {open && (
        <ScrollArea.Autosize mah={180} type="auto">
          <Stack gap={4} mt={4} pr="sm" role="list" aria-label={title}>
            {items.map((item) => (
              <Group key={item.id} justify="space-between" gap="xs" wrap="nowrap" role="listitem">
                <Text size="xs">{describe(item)}</Text>
                <Button
                  size="compact-xs"
                  variant="light"
                  aria-label={`Restore ${describe(item)}`}
                  loading={hidden.restoring === item.id}
                  disabled={hidden.restoring !== null}
                  onClick={() => hidden.restore(item.id)}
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
