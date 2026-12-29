import { useState } from "react";
import { ActionIcon, Button, Card, Title, Group, Modal, Text, Badge, Stack, Divider, Box, Tooltip } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { formatPlainDate, isoWeekInfo, sortByDateDesc } from "../../../lib/dates";
import { possibleDuplicates, sourceName, sportLabel } from "../../../lib/workouts";

// Sport color + icon (emoji to avoid extra deps)
const SPORT_META = {
  Rowing: { color: '#4c6ef5', icon: '🚣' },
  Cycling: { color: '#228be6', icon: '🚴' },
  Weights: { color: '#7048e8', icon: '🏋️' },
  Running: { color: '#12b886', icon: '🏃' },
  Walking: { color: '#fab005', icon: '🚶' },
  OTHER: { color: '#868e96', icon: '⚪' },
};

const INTENSITY_COLORS = {
  'Very Low': '#2f9e44',
  'Low': '#12b886',
  'Medium': '#fab005',
  'High': '#fd7e14',
  'Very High': '#fa5252',
};

function formatDistance(dist) {
  if (dist == null || dist === '' || isNaN(Number(dist))) return null;
  const m = Number(dist);
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

function formatDuration(mins) {
  if (mins == null || mins === '' || isNaN(Number(mins))) return null;
  const m = Number(mins);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

const WEEK_COLORS = [
  '#4c6ef5',
  '#228be6',
  '#12b886',
  '#fab005',
  '#fd7e14',
  '#fa5252',
  '#7048e8',
  '#868e96',
];

export default function MyPastWorkouts({ workouts = [], onDelete, onHide }) {
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const sorted = sortByDateDesc(workouts.filter(w => w?.date));

  const duplicates = possibleDuplicates(sorted);

  // Group by date (YYYY-MM-DD)
  const groups = sorted.reduce((acc, w) => {
    acc[w.date] = acc[w.date] || [];
    acc[w.date].push(w);
    return acc;
  }, {});

  const orderedKeys = Object.keys(groups); // already newest first

  async function confirmDelete() {
    setDeleting(true);
    const deleted = await onDelete(toDelete);
    setDeleting(false);
    if (deleted) setToDelete(null);
  }

  return (
    <Card withBorder padding="lg" radius="lg">
      <Title order={2} mb="md">My Past Workouts</Title>
      {sorted.length === 0 ? (
        <Text c="dimmed" size="sm" m={0}>No workouts logged yet.</Text>
      ) : (
        <Stack gap="md">
          {orderedKeys.map(dateKey => {
            const dateLabel = formatPlainDate(dateKey);
            const dayWorkouts = groups[dateKey];
            const weekInfo = isoWeekInfo(dateKey);
            let weekBadge = null;
            let weekColor = 'var(--mantine-color-gray-4)';
            if (weekInfo) {
              const hash = (weekInfo.year * 53 + weekInfo.week) % WEEK_COLORS.length;
              weekColor = WEEK_COLORS[hash];
              const rangeLabel = `${weekInfo.weekStart.toLocaleDateString(undefined,{month:'short',day:'numeric'})} – ${weekInfo.weekEnd.toLocaleDateString(undefined,{month:'short',day:'numeric'})}`;
              weekBadge = (
                <Tooltip label={`Week ${weekInfo.week} (${rangeLabel})`} withArrow>
                  <Badge size="xs" variant="light" color="blue" radius="sm">
                    W{weekInfo.week}
                  </Badge>
                </Tooltip>
              );
            }
            return (
              <Box key={dateKey}>
                <Group gap={8} mb={6} align="center" wrap="nowrap">
                  <Text component="div" fw={600} size="sm" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {dateLabel}
                    {weekBadge}
                  </Text>
                  <Divider style={{ flex: 1 }} />
                </Group>
                <Stack gap={6}
                  style={{
                    borderLeft: `3px solid ${weekColor}`,
                    marginLeft: 4,
                    paddingLeft: 12,
                  }}
                >
                  {dayWorkouts.map((w) => {
                    const sportKey = SPORT_META[w.sport] ? w.sport : 'OTHER';
                    const { color, icon } = SPORT_META[sportKey];
                    const distance = formatDistance(w.distance);
                    const duration = formatDuration(w.duration);
                    const intensity = w.intensity && INTENSITY_COLORS[w.intensity] ? w.intensity : null;
                    const source = sourceName(w);
                    return (
                      <Group
                        key={w.id}
                        align="flex-start"
                        wrap="nowrap"
                        style={{
                          background: 'var(--mantine-color-gray-0)',
                          border: `1px solid ${weekColor}33`,
                          borderRadius: 10,
                          padding: '8px 12px',
                          position: 'relative',
                        }}
                      >
                        {/* Sport icon circle */}
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 12,
                            background: color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 22,
                            color: 'white',
                            flexShrink: 0,
                            boxShadow: '0 2px 4px rgba(0,0,0,0.15)'
                          }}
                          aria-label={sportKey}
                          title={sportKey}
                        >
                          {icon}
                        </div>
                        <Stack gap={2} style={{ flex: 1 }}>
                          <Group gap={6} wrap="wrap" align="center">
                            <Text component="span" fw={600} size="sm">{sportLabel(w)}</Text>
                            {source && (
                              <Badge variant="outline" size="xs" radius="sm" color="gray">{source}</Badge>
                            )}
                            {w.type && (
                              <Badge variant="light" size="xs" radius="sm" color="indigo">{w.type}</Badge>
                            )}
                            {intensity && (
                              <Badge variant="filled" size="xs" radius="sm" style={{ background: INTENSITY_COLORS[intensity] }}>
                                {intensity}
                              </Badge>
                            )}
                          </Group>
                          <Group gap={10} wrap="wrap" c="dimmed" fz={12}>
                            {distance && <Text component="span" size="xs">{distance}</Text>}
                            {duration && <Text component="span" size="xs">{duration}</Text>}
                            {w.notes && <Text component="span" size="xs" lineClamp={1} style={{ maxWidth: 280 }}>{`Notes: ${w.notes}`}</Text>}
                          </Group>
                          {duplicates.has(w.id) && (
                            <Text size="xs" c="dimmed" fs="italic">
                              Possible duplicate: you have an entered and a synced workout for this sport and day, and both count in your totals.
                            </Text>
                          )}
                        </Stack>
                        {source ? (
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            style={{ flexShrink: 0 }}
                            aria-label={`Remove ${sportLabel(w)} workout on ${dateLabel} from Blades`}
                            title="Can be undone under Hidden workouts"
                            onClick={() => onHide(w)}
                          >
                            Remove from Blades
                          </Button>
                        ) : (
                          <ActionIcon
                            size="sm"
                            color="red"
                            variant="subtle"
                            aria-label={`Delete ${w.sport} workout on ${dateLabel}`}
                            onClick={() => setToDelete(w)}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        )}
                      </Group>
                    );
                  })}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}
      <Modal
        opened={toDelete !== null}
        onClose={() => !deleting && setToDelete(null)}
        title="Delete workout?"
        centered
        radius="lg"
      >
        <Text size="sm" mb="md">
          {toDelete && `${toDelete.sport} on ${formatPlainDate(toDelete.date)} will be deleted. This can't be undone.`}
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="subtle" disabled={deleting} onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="red" loading={deleting} onClick={confirmDelete}>Delete</Button>
        </Group>
      </Modal>
    </Card>
  );
}
