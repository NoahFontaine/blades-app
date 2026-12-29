import { useMemo } from "react";
import { Card, Title, Text, Group, Badge, Stack, Loader } from "@mantine/core";
import { sortByDateDesc } from "../../../lib/dates";
import { sourceName, sportLabel } from "../../../lib/workouts";

// Sport meta (emoji + color)
const SPORT_META = {
  Rowing: { color: '#4c6ef5', icon: '🚣' },
  Cycling: { color: '#228be6', icon: '🚴' },
  Weights: { color: '#7048e8', icon: '🏋️' },
  Running: { color: '#12b886', icon: '🏃' },
  Walking: { color: '#fab005', icon: '🚶' },
  OTHER: { color: '#868e96', icon: '⚪' },
};

function formatDistance(dist) {
  const n = Number(dist);
  if (isNaN(n) || n <= 0) return null;
  return n >= 1000 ? (n/1000).toFixed(2) + ' km' : n + ' m';
}
function formatDuration(mins) {
  const n = Number(mins);
  if (isNaN(n) || n <= 0) return null;
  if (n < 60) return n + ' min';
  const h = Math.floor(n/60); const r = n % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}
export default function TeamPastWorkouts({ workouts = [], label, loading = false }) {
  const sortedWorkouts = useMemo(() => sortByDateDesc(workouts), [workouts]);

  // Aggregated stats
  const { totalDistance, totalMinutes } = useMemo(() => {
    return sortedWorkouts.reduce((acc, w) => {
      acc.totalDistance += Number(w.distance) || 0;
      acc.totalMinutes += Number(w.duration) || 0;
      return acc;
    }, { totalDistance: 0, totalMinutes: 0 });
  }, [sortedWorkouts]);

  const workoutsCount = sortedWorkouts.length;
  const totalHours = (totalMinutes/60).toFixed(1);
  const totalDistanceLabel = totalDistance >= 1000
    ? (totalDistance/1000).toFixed(1)+' km'
    : totalDistance + ' m';

  const showEmpty = !loading && workoutsCount === 0;

  return (
    <Card radius="lg" withBorder padding="lg">
      <Group justify="space-between" align="flex-start" mb="md">
        <div>
          <Title order={2} mb={4}>Team Workouts</Title>
          <Text size="sm" c="dimmed">
            {label}
          </Text>
        </div>
        <Group gap={8} wrap="nowrap">
          <Badge variant="light" color="teal" radius="sm" size="sm">{workoutsCount} workouts</Badge>
            <Badge variant="light" color="blue" radius="sm" size="sm">{totalHours}h</Badge>
          <Badge variant="light" color="indigo" radius="sm" size="sm">{totalDistanceLabel}</Badge>
        </Group>
      </Group>

      {loading && (
        <Group gap={8} align="center" mt="sm">
          <Loader size="sm" />
          <Text size="sm">Loading workouts…</Text>
        </Group>
      )}

      {showEmpty && (
        <Text size="sm" c="dimmed" mt="sm">No team workouts yet.</Text>
      )}

      {!loading && workoutsCount > 0 && (
        <Stack gap="sm" mt="xs">
          {sortedWorkouts.map((w) => {
            const sportKey = SPORT_META[w.sport] ? w.sport : 'OTHER';
            const { icon, color } = SPORT_META[sportKey];
            const dLabel = formatDistance(w.distance);
            const source = sourceName(w);
            const durLabel = formatDuration(w.duration);
            return (
              <Card
                key={w.id}
                padding="sm"
                radius="md"
                withBorder
                style={{ borderColor: color + '55' }}
              >
                <Group align="flex-start" gap={10} wrap="nowrap">
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      background: color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 24,
                      color: 'white',
                      flexShrink: 0
                    }}
                    title={sportKey}
                    aria-label={sportKey}
                  >
                    {icon}
                  </div>
                  <Stack gap={4} style={{ flex: 1 }}>
                    <Group gap={8} wrap="wrap" align="center">
                      <Text fw={600} size="sm">{source ? sportLabel(w) : sportKey}</Text>
                      {source && <Badge size="xs" variant="outline" color="gray" radius="sm">{source}</Badge>}
                      {w.type && <Badge size="xs" variant="light" color="indigo" radius="sm">{w.type}</Badge>}
                      {w.intensity && <Badge size="xs" variant="filled" color="gray" radius="sm">{w.intensity}</Badge>}
                    </Group>
                    <Group gap={14} wrap="wrap" c="dimmed" fz={12}>
                      <Text size="xs">{w.date}</Text>
                      {dLabel && <Text size="xs">{dLabel}</Text>}
                      {durLabel && <Text size="xs">{durLabel}</Text>}
                      <Text size="xs">by {w.user?.name || 'Unknown'}</Text>
                    </Group>
                  </Stack>
                </Group>
              </Card>
            );
          })}
        </Stack>
      )}
    </Card>
  );
}
