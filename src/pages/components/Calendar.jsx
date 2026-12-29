import { useCallback, useMemo, useState } from "react";
import {
  ActionIcon,
  Button,
  Card,
  Divider,
  Group,
  SegmentedControl,
  Select,
  Text,
} from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconPlus, IconRefresh } from "@tabler/icons-react";
import { listHiddenTimes, restoreHiddenTime } from "../../api";
import { CALENDARS } from "../../connectionKinds";
import { describeWhen, fromApi } from "../../lib/calendarEvents";
import { addDays, startOfDay, startOfWeek } from "../../lib/dates";
import { notifyError } from "../../lib/notify";
import { CALENDAR_NAMES } from "../../lib/providers";
import { SQUADS } from "../../lib/squads";
import { useProfile } from "../../profileContext";
import CalendarConnections from "./calendar/CalendarConnections";
import DayList from "./calendar/DayList";
import EventDialog from "./calendar/EventDialog";
import ImportButtons from "./calendar/ImportButtons";
import { useEvents } from "./calendar/useEvents";
import WeekGrid from "./calendar/WeekGrid";
import ConfirmDialog from "./ConfirmDialog";
import { useConnections } from "./connections/useConnections";
import { useHidden } from "./connections/useHidden";
import LoadError from "./LoadError";

const EVERYONE = "all";
const loadHiddenTimes = async () => (await listHiddenTimes()).map(fromApi);

function weekTitle(start) {
  const end = addDays(start, 6);
  const format = (date, options) => date.toLocaleDateString(undefined, options);
  if (start.getMonth() === end.getMonth()) {
    return `${format(start, { month: "long", day: "numeric" })} – ${end.getDate()}, ${end.getFullYear()}`;
  }
  const short = { month: "short", day: "numeric" };
  return `${format(start, short)} – ${format(end, { ...short, year: "numeric" })}`;
}

/** `minutes` after midnight on the clock, also on days when the clocks change. */
function atMinute(day, minutes) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
}

export default function Calendar() {
  const { profile, isCoach } = useProfile();
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [view, setView] = useState("me"); // me | squad
  const [coachChoice, setCoachChoice] = useState(null); // a squad or EVERYONE
  const [dialogEvent, setDialogEvent] = useState(null);
  const [toHide, setToHide] = useState(null); // a synced event
  const mine = view === "me";

  // An athlete's squad view is always their own squad; coaches can pick any.
  const group = isCoach ? coachChoice ?? profile.squad ?? EVERYONE : profile.squad;
  let scope = "me";
  if (!mine) scope = group === EVERYONE ? "all" : group && "squad";

  const owner = useMemo(() => ({ id: profile.id, name: profile.name }), [profile.id, profile.name]);
  const { events, loading, error, refresh, create, update, remove, hide } = useEvents({
    weekStart,
    scope,
    // The API ignores an athlete's squad, but sending it reloads the view when they change squad.
    squad: scope === "squad" ? group : undefined,
    owner,
  });

  const hidden = useHidden({
    list: loadHiddenTimes,
    restore: restoreHiddenTime,
    onRestored: refresh,
    errorTitle: "Couldn't restore that time",
  });
  const reloadHidden = hidden.reload;
  const refreshAll = useCallback(() => {
    refresh();
    reloadHidden();
  }, [refresh, reloadHidden]);
  const connections = useConnections(CALENDARS, refreshAll); // here, so syncing goes on in the squad view

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  function goTo(date) {
    setSelectedDate(startOfDay(date));
    setWeekStart(startOfWeek(date));
  }

  const createAt = useCallback((day, startMinute, endMinute) => {
    setSelectedDate(day);
    setDialogEvent({ start: atMinute(day, startMinute), end: atMinute(day, endMinute) });
  }, []);

  async function handleDelete(event) {
    try {
      await remove(event.id);
    } catch (err) {
      notifyError("Couldn't delete the event", err);
    }
  }

  async function handleHide(event) {
    setToHide(null);
    try {
      await hide(event);
      refresh(); // the hidden time may also have cut into another block, or one that just changed
    } catch (err) {
      const changed = err.status === 404;
      const name = CALENDAR_NAMES[event.source];
      notifyError(
        "Couldn't remove that time",
        changed ? { message: `It had already changed in ${name}, so your calendar was reloaded.` } : err
      );
      if (!changed) return;
    }
    reloadHidden();
  }

  return (
    <Card withBorder radius="lg" p="lg">
      <Group justify="space-between" mb="sm" wrap="wrap">
        <Group gap={6}>
          <ActionIcon
            variant="light"
            onClick={() => goTo(addDays(weekStart, -7))}
            aria-label="Previous week"
          >
            <IconChevronLeft size={16} />
          </ActionIcon>
          <Text fw={600}>{weekTitle(weekStart)}</Text>
          <ActionIcon
            variant="light"
            onClick={() => goTo(addDays(weekStart, 7))}
            aria-label="Next week"
          >
            <IconChevronRight size={16} />
          </ActionIcon>
          <Button size="compact-sm" variant="subtle" onClick={() => goTo(new Date())}>
            Today
          </Button>
        </Group>
        <Group gap={8}>
          <SegmentedControl
            size="xs"
            aria-label="Whose calendar"
            value={view}
            onChange={setView}
            data={[
              { value: "me", label: "My calendar" },
              { value: "squad", label: "Squad" },
            ]}
          />
          {isCoach && !mine && (
            <Select
              size="xs"
              w={130}
              aria-label="Choose a squad"
              allowDeselect={false}
              value={group}
              onChange={setCoachChoice}
              data={[{ value: EVERYONE, label: "Everyone" }, ...SQUADS]}
            />
          )}
        </Group>
        <Group gap={8}>
          <Button
            size="compact-sm"
            variant="subtle"
            leftSection={<IconRefresh size={14} />}
            loading={loading}
            onClick={refreshAll}
          >
            Refresh
          </Button>
          {mine && (
            <>
              <ImportButtons onImported={refresh} />
              <Button
                size="compact-sm"
                leftSection={<IconPlus size={14} />}
                onClick={() => createAt(selectedDate, 9 * 60, 10 * 60)}
              >
                Add
              </Button>
            </>
          )}
        </Group>
      </Group>

      {mine && <CalendarConnections connections={connections} hidden={hidden} />}
      {error && (
        <LoadError title="Couldn't load events" message={error.message} onRetry={refresh} />
      )}
      {scope === null && (
        <Text size="sm" c="dimmed">
          Pick a squad in your profile to see when your squad is busy.
        </Text>
      )}

      <Divider my="sm" />

      <WeekGrid
        days={days}
        events={events}
        myId={profile.id}
        selectedDate={selectedDate}
        onSelectDay={setSelectedDate}
        onEdit={setDialogEvent}
        onHide={setToHide}
        onCreate={mine ? createAt : undefined}
      />

      <Divider my="md" />

      <DayList
        day={selectedDate}
        events={events}
        myId={profile.id}
        onEdit={setDialogEvent}
        onDelete={handleDelete}
        onHide={setToHide}
      />

      {toHide && (
        <ConfirmDialog
          title="Remove from Blades?"
          confirmLabel="Remove from Blades"
          color="blue"
          onConfirm={() => handleHide(toHide)}
          onClose={() => setToHide(null)}
        >
          {describeWhen(toHide)}: this time disappears for you and your squad. It stays in{" "}
          {CALENDAR_NAMES[toHide.source]}. You can restore it under Hidden times in My calendar.
        </ConfirmDialog>
      )}
      {dialogEvent && (
        <EventDialog
          event={dialogEvent}
          onClose={() => setDialogEvent(null)}
          onCreate={create}
          onUpdate={update}
        />
      )}
    </Card>
  );
}
