import { useState } from "react";
import { Button, Checkbox, Group, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { DateInput, TimeInput } from "@mantine/dates";
import { changesOnly, fromForm, toForm } from "../../../lib/calendarEvents";
import { addDays, parsePlainDate, toPlainDate } from "../../../lib/dates";
import { useClientId } from "../../../lib/useClientId";

/** Moves the end date along with the start, so the event keeps its length in days. */
function moveStart(form, startDate) {
  const [from, to, end] = [form.startDate, startDate, form.endDate].map(parsePlainDate);
  if (!from || !to || !end) return { ...form, startDate };
  const days = Math.round((to - from) / 86400000);
  return { ...form, startDate, endDate: toPlainDate(addDays(end, days)) };
}

/** `event` is what to edit, or for a new one just its `start` and `end`. */
export default function EventDialog({ event, onClose, onCreate, onUpdate }) {
  const [original] = useState(() => toForm(event));
  const [form, setForm] = useState(original);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const { clientIdFor } = useClientId();
  const editing = event.id !== undefined;
  const set = (field) => (value) => setForm((prev) => ({ ...prev, [field]: value }));

  async function save(e) {
    e.preventDefault();
    const { body, error: problem } = fromForm(form);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) await onUpdate(event.id, changesOnly(body, form, original));
      else await onCreate({ ...body, client_id: clientIdFor(body) });
    } catch (err) {
      setError(`Couldn't save the event. ${err.message}`);
      setSaving(false);
      return;
    }
    onClose();
  }

  return (
    <Modal
      opened
      onClose={() => !saving && onClose()}
      title={editing ? "Edit Busy Event" : "Add Busy Event"}
      centered
      radius="lg"
      size={480}
    >
      <form onSubmit={save} noValidate>
        <Stack>
          <TextInput
            label="Title"
            placeholder="Session / Meeting / Outing"
            description="Only you can see the title and notes. Others see that you're busy."
            maxLength={200}
            value={form.title}
            onChange={(e) => set("title")(e.currentTarget.value)}
            data-autofocus
          />
          <Textarea
            label="Notes"
            placeholder="Optional details"
            maxLength={5000}
            value={form.notes}
            onChange={(e) => set("notes")(e.currentTarget.value)}
            minRows={2}
            autosize
          />
          <Checkbox
            label="All day"
            checked={form.allDay}
            onChange={(e) => set("allDay")(e.currentTarget.checked)}
          />
          <Group grow align="flex-start">
            <DateInput
              label={form.allDay ? "First day" : "Start date"}
              valueFormat="YYYY-MM-DD"
              value={form.startDate}
              onChange={(value) => setForm((prev) => moveStart(prev, value))}
            />
            {!form.allDay && (
              <TimeInput
                label="Start time"
                value={form.startTime}
                onChange={(e) => set("startTime")(e.currentTarget.value)}
              />
            )}
          </Group>
          <Group grow align="flex-start">
            <DateInput
              label={form.allDay ? "Last day" : "End date"}
              valueFormat="YYYY-MM-DD"
              value={form.endDate}
              onChange={set("endDate")}
            />
            {!form.allDay && (
              <TimeInput
                label="End time"
                value={form.endTime}
                onChange={(e) => set("endTime")(e.currentTarget.value)}
              />
            )}
          </Group>
          {error && (
            <Text c="red" size="sm" role="alert">
              {error}
            </Text>
          )}
          <Group justify="flex-end" mt="sm">
            <Button variant="subtle" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Update" : "Add"}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
