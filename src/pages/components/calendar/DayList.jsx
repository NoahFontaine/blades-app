import { ActionIcon, Badge, Card, Group, ScrollArea, Stack, Text, useMantineTheme } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { describeTime, overlapsDay } from "../../../lib/calendarEvents";
import { formatPlainDate, toPlainDate } from "../../../lib/dates";
import { appearance } from "./appearance";

export default function DayList({ day, events, myId, onEdit, onDelete }) {
  const theme = useMantineTheme();
  const canEdit = (event) => event.editable && event.user.id === myId;
  const shown = events
    .filter((event) => overlapsDay(event, day))
    .sort((a, b) => b.allDay - a.allDay || a.start - b.start);

  return (
    <Stack gap="xs" mt="xs">
      <Group justify="space-between" align="center">
        <Text fw={600} size="sm">
          {formatPlainDate(toPlainDate(day))} ({shown.length} event{shown.length !== 1 && "s"})
        </Text>
        {shown.some(canEdit) && (
          <Text size="xs" c="dimmed">
            Click event block to edit
          </Text>
        )}
      </Group>
      <ScrollArea.Autosize mah={220} type="auto">
        <Stack gap="sm" pr="sm" mt={4}>
          {shown.length === 0 && (
            <Text size="xs" c="dimmed">
              No events this day.
            </Text>
          )}
          {shown.map((event) => {
            const { color, label, title } = appearance(event, myId);
            return (
              <Card
                key={event.id}
                withBorder
                radius="md"
                padding="xs"
                style={{
                  borderColor: theme.colors[color][4],
                  cursor: canEdit(event) ? "pointer" : "default",
                }}
                onClick={() => canEdit(event) && onEdit(event)}
              >
                <Group justify="space-between" align="flex-start" gap={6} wrap="nowrap">
                  <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                    <Group gap={6}>
                      <Badge size="xs" variant="light" color={color} radius="sm">
                        {label}
                      </Badge>
                      {event.allDay && (
                        <Badge size="xs" variant="outline" color="yellow" radius="sm">
                          All day
                        </Badge>
                      )}
                    </Group>
                    <Text size="sm" fw={600} style={{ lineHeight: 1.1, overflowWrap: "anywhere" }}>
                      {title}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {describeTime(event)}
                    </Text>
                    {event.notes && (
                      <Text size="xs" c="dimmed" lineClamp={2}>
                        {event.notes}
                      </Text>
                    )}
                  </Stack>
                  {canEdit(event) && (
                    <ActionIcon
                      size="sm"
                      color="red"
                      variant="subtle"
                      aria-label={`Delete ${title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(event);
                      }}
                    >
                      <IconTrash size={14} />
                    </ActionIcon>
                  )}
                </Group>
              </Card>
            );
          })}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  );
}
