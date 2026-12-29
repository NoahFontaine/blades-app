import { useState } from "react";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";

/**
 * Asks before running `onConfirm`. Stays open while that runs, and shows the reason if it fails.
 * `onConfirm` closes the dialog itself, because it may lead to a next question.
 */
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  color = "red",
  onConfirm,
  onClose,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal opened onClose={() => !busy && onClose()} title={title} centered radius="lg">
      <Stack>
        <Text size="sm">{children}</Text>
        {error && (
          <Text c="red" size="sm" role="alert">
            {error}
          </Text>
        )}
        <Group justify="flex-end" gap="sm">
          <Button variant="subtle" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button color={color} loading={busy} onClick={confirm}>
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
