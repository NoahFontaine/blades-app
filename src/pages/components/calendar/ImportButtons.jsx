import { useRef, useState } from "react";
import { Button, FileButton, Group, Modal, Stack, Text, Textarea } from "@mantine/core";
import { IconDownload, IconUpload } from "@tabler/icons-react";
import { importEvents } from "../../../api";
import { notifyError, notifySuccess } from "../../../lib/notify";

const BATCH = 1000; // the API's maximum

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Imports .ics text and resolves to a message for the user. Repeating an import updates the same events. */
async function importIcs(text) {
  const { parseIcs } = await import("../../../lib/ics"); // only loaded when someone imports
  const { events, skipped, truncated } = parseIcs(text);
  if (events.length === 0) throw new Error("There are no events to import in that calendar.");
  let imported = 0;
  let updated = 0;
  for (let i = 0; i < events.length; i += BATCH) {
    try {
      const result = await importEvents(events.slice(i, i + BATCH));
      imported += result.imported;
      updated += result.updated;
    } catch (cause) {
      if (i === 0) throw cause;
      throw new Error(
        `Only ${i} of ${events.length} events were imported. Import the file again to finish. ${cause.message}`,
        { cause }
      );
    }
  }
  return [
    `${plural(imported, "event")} added, ${updated} updated.`,
    skipped > 0 && `${plural(skipped, "event")} couldn't be read.`,
    truncated && "Some very long series were cut short.",
  ]
    .filter(Boolean)
    .join(" ");
}

export default function ImportButtons({ onImported }) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const resetFile = useRef(null);

  async function run(getText) {
    setBusy(true);
    try {
      notifySuccess(await importIcs(await getText()));
    } finally {
      setBusy(false);
      onImported(); // also after a failure, which may have imported a part
    }
  }

  async function importFile(file) {
    if (!file) return;
    try {
      await run(() => file.text());
    } catch (err) {
      notifyError("Couldn't import the calendar", err);
    } finally {
      resetFile.current?.(); // lets the same file be chosen again
    }
  }

  async function importPasted() {
    setError(null);
    try {
      await run(async () => text);
    } catch (err) {
      setError(err.message);
      return;
    }
    setText("");
    setPasteOpen(false);
  }

  function close() {
    if (busy) return;
    setPasteOpen(false);
    setError(null);
  }

  return (
    <>
      <FileButton onChange={importFile} accept=".ics,text/calendar" resetRef={resetFile}>
        {(props) => (
          <Button
            {...props}
            variant="outline"
            size="compact-sm"
            loading={busy && !pasteOpen}
            leftSection={<IconUpload size={14} />}
          >
            Import .ics
          </Button>
        )}
      </FileButton>
      <Button
        size="compact-sm"
        variant="light"
        disabled={busy}
        leftSection={<IconDownload size={14} />}
        onClick={() => setPasteOpen(true)}
      >
        Paste .ics
      </Button>

      <Modal opened={pasteOpen} onClose={close} title="Paste .ics" centered radius="lg" size={560}>
        <Stack>
          <Textarea
            label="Calendar text"
            description="Repeating events are added from 30 days ago to a year from now."
            placeholder="BEGIN:VCALENDAR…"
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
            rows={10}
            radius="md"
            data-autofocus
          />
          {error && (
            <Text c="red" size="sm" role="alert">
              {error}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="subtle" disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!text.trim()} onClick={importPasted}>
              Import
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
