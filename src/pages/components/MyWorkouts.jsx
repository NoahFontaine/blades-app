import { useCallback, useState } from "react";
import {
  Button,
  Stack,
  Title,
  Modal,
  Group,
  Badge,
  Select,
  NumberInput,
  Textarea,
  Text,
  Loader,
} from "@mantine/core";
import { DateInput, TimePicker } from "@mantine/dates";
import {
  createWorkout,
  deleteWorkout,
  hideWorkout,
  listHiddenWorkouts,
  restoreWorkout,
  shareFitness,
} from "../../api";
import { FITNESS } from "../../connectionKinds";
import { formatPlainDate, sortByDateDesc, toPlainDate } from "../../lib/dates";
import { notifyError } from "../../lib/notify";
import { useClientId } from "../../lib/useClientId";
import { squadColor } from "../../lib/squads";
import { sourceName, sportLabel } from "../../lib/workouts";
import { useProfile } from "../../profileContext";
import ConfirmDialog from "./ConfirmDialog";
import { useConnections } from "./connections/useConnections";
import { useHidden } from "./connections/useHidden";
import FitnessConnections from "./fitness/FitnessConnections";
import LoadError from "./LoadError";
import MyPastWorkouts from "./myWorkoutComponents/MyPastWorkouts";
import MyStats from "./myWorkoutComponents/MyStats";
import { useWorkouts } from "./useWorkouts";

const LIMIT = 1000; // the API's maximum

export default function MyWorkouts() {
  const { profile } = useProfile();
  const {
    workouts: loaded,
    loading,
    error,
    setWorkouts,
    refresh,
    retry,
  } = useWorkouts("me", profile.id, LIMIT);
  const hidden = useHidden({
    list: listHiddenWorkouts,
    restore: restoreWorkout,
    onRestored: refresh,
    errorTitle: "Couldn't restore that workout",
  });
  const reloadHidden = hidden.reload;
  const refreshAll = useCallback(() => {
    refresh();
    reloadHidden();
  }, [refresh, reloadHidden]);
  const connections = useConnections(FITNESS, refreshAll);
  const [toHide, setToHide] = useState(null); // a synced workout
  const [hiding, setHiding] = useState([]); // ids being hidden, which don't show any more
  const workouts = hiding.length > 0 ? loaded.filter((w) => !hiding.includes(w.id)) : loaded;
  const [distance, setDistance] = useState("");
  const [type, setType] = useState("");
  const [sport, setSport] = useState("");
  const [today, setToday] = useState(null); // as of when the form was opened
  const [pickedDate, setPickedDate] = useState(undefined); // undefined until the user chooses or clears it
  const date = pickedDate === undefined ? today : pickedDate;
  const [intensity, setIntensity] = useState("");
  const [durationTime, setDurationTime] = useState("");
  const [opened, setOpened] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [notes, setNotes] = useState("");
  const { clientIdFor, renewClientId } = useClientId();

  // Convert durationTime (string) -> minutes (number)
  const durationMinutes = (() => {
    if (!durationTime || typeof durationTime !== "string") return 0;
    const [hh, mm] = durationTime.split(":").map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return 0;
    return hh * 60 + mm;
  })();

  function openModal() {
    setToday(toPlainDate(new Date()));
    setOpened(true);
  }

  function closeModal() {
    if (submitting) return;
    setOpened(false);
    setSaveError(null);
  }

  async function handleSave() {
    setSubmitting(true);
    setSaveError(null);
    // Trying again another day must send the same workout, or it could be saved twice.
    setPickedDate(date);
    try {
      const body = {
        date, // DateInput gives a plain YYYY-MM-DD string
        sport,
        type,
        duration: durationMinutes,
        intensity,
        distance: distance === "" ? null : Number(distance),
        notes: notes.trim() || null,
      };
      const saved = await createWorkout({ ...body, client_id: clientIdFor(body) });
      renewClientId();
      setWorkouts((prev) => sortByDateDesc([saved, ...prev.filter((w) => w.id !== saved.id)]));
      setDistance("");
      setSport("");
      setType("");
      setPickedDate(undefined);
      setIntensity("");
      setDurationTime("");
      setNotes("");
      setOpened(false);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  /** Resolves to whether the workout was deleted. */
  async function handleDelete(workout) {
    try {
      await deleteWorkout(workout.id);
    } catch (err) {
      if (err.status !== 404) {
        notifyError("Couldn't delete the workout", err);
        return false;
      }
      // Already deleted, for example in another tab.
    }
    setWorkouts((prev) => prev.filter((w) => w.id !== workout.id));
    return true;
  }

  async function handleHide(workout) {
    const { id } = workout;
    setToHide(null);
    setHiding((ids) => [...ids, id]);
    try {
      await hideWorkout(id);
      setWorkouts((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      const gone = err.status === 404;
      if (gone) await refresh();
      const message = `It is no longer in ${sourceName(workout)}, so your workouts were reloaded.`;
      notifyError("Couldn't remove that workout", gone ? { message } : err);
    }
    setHiding((ids) => ids.filter((other) => other !== id));
    reloadHidden();
  }

  const share = (provider, shared) =>
    connections.update(provider, "change sharing for", { shared }, () =>
      shareFitness(provider, shared)
    );

  return (
    <Stack>
      <FitnessConnections connections={connections} hidden={hidden} onShare={share} />
      <Group justify="flex-end">
        <Button onClick={openModal} variant="light" disabled={loading || !!error}>
          New Workout
        </Button>
      </Group>

      <Modal
        opened={opened}
        onClose={closeModal}
        title={
          <Group gap="sm">
            <Title order={4} style={{ margin: 0 }}>
              Log Workout
            </Title>
            <Badge
              variant="light"
              radius="xl"
              color={squadColor(profile.squad)}
            >
              {profile.squad || "No squad"}
            </Badge>
          </Group>
        }
        centered
        overlayProps={{ opacity: 0.75, blur: 3 }}
        radius="lg"
      >
        <Stack gap="sm">
          <Select
            label="Sport"
            placeholder="Choose sport"
            data={[
              "Rowing",
              "Cycling",
              "Weights",
              "Running",
              "Walking",
              "OTHER",
            ]}
            value={sport}
            onChange={setSport}
            searchable
          />
          <Select
            label="Workout Type"
            placeholder="e.g. Steady, Intervals..."
            data={["Steady", "Intervals", "Tempo", "Test", "Recovery"]}
            value={type}
            onChange={setType}
            searchable
          />
          <Stack gap={4}>
            <span style={{ fontSize: 14, fontWeight: 500 }}>Intensity</span>
            <Group gap="xs">
              {["Very Low", "Low", "Medium", "High", "Very High"].map((lvl) => {
                const color =
                  lvl === "Very High"
                    ? "red"
                    : lvl === "High"
                    ? "orange"
                    : lvl === "Medium"
                    ? "yellow"
                    : lvl === "Low"
                    ? "teal"
                    : "green";
                return (
                  <Button
                    key={lvl}
                    size="xs"
                    variant={intensity === lvl ? "filled" : "light"}
                    color={color}
                    onClick={() => setIntensity(intensity === lvl ? "" : lvl)}
                  >
                    {lvl
                      .split(" ")
                      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                      .join(" ")}
                  </Button>
                );
              })}
            </Group>
          </Stack>
          <NumberInput
            label="Distance (m)"
            placeholder="e.g. 5000"
            value={distance}
            onChange={(v) => setDistance(v ? String(v) : "")}
            min={0}
            allowDecimal={false}
            thousandSeparator=","
          />
          <TimePicker
            label="Duration (hh:mm)"
            value={durationTime}
            onChange={setDurationTime}
            withSeconds={false}
            min={0}
          />
          <DateInput
            label="Date"
            value={date}
            onChange={setPickedDate}
            placeholder="Pick date"
            valueFormat="YYYY-MM-DD"
            clearable
          />
          <Textarea
            label="Notes"
            placeholder="Optional notes (conditions, splits, how it felt...)"
            minRows={1}
            autosize
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          {saveError && (
            <Text c="red" size="sm" role="alert">
              Couldn't save the workout. {saveError}
            </Text>
          )}
          <Group justify="flex-end" gap="sm" mt="sm">
            <Button variant="subtle" disabled={submitting} onClick={closeModal}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={
                submitting ||
                !date ||
                !sport ||
                !type ||
                !durationMinutes ||
                !intensity
              }
              loading={submitting}
            >
              Save
            </Button>
          </Group>
        </Stack>
      </Modal>

      {loading && <Loader size="sm" />}
      {error && (
        <LoadError title="Couldn't load your workouts" message={error.message} onRetry={retry} />
      )}
      {!loading && !error && (
        <>
          {workouts.length === LIMIT && (
            <Text c="dimmed" size="sm">Showing your latest {LIMIT} workouts only.</Text>
          )}
          <MyStats workouts={workouts} />
          <MyPastWorkouts workouts={workouts} onDelete={handleDelete} onHide={setToHide} />
        </>
      )}
      {toHide && (
        <ConfirmDialog
          title="Remove from Blades?"
          confirmLabel="Remove from Blades"
          color="blue"
          onConfirm={() => handleHide(toHide)}
          onClose={() => setToHide(null)}
        >
          {sportLabel(toHide)} on {formatPlainDate(toHide.date)} disappears for you, and for your squad
          and coaches if you share it. It stays in {sourceName(toHide)}. You can restore it under Hidden
          workouts.
        </ConfirmDialog>
      )}
    </Stack>
  );
}
