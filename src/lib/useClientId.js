import { useCallback, useRef } from "react";

/**
 * An id that lets the API recognise a repeated save, so retrying after a lost answer can't add
 * something twice. It stays the same while the same content is retried. Changed content gets a new
 * one, because the API would otherwise answer with the earlier entry and drop the change.
 */
export function useClientId() {
  const last = useRef({ id: null, content: null });

  const clientIdFor = useCallback((body) => {
    const content = JSON.stringify(body);
    if (last.current.content !== content) last.current = { id: crypto.randomUUID(), content };
    return last.current.id;
  }, []);

  /** Call after a successful save: the next entry is a new one, even if it is identical. */
  const renewClientId = useCallback(() => {
    last.current = { id: null, content: null };
  }, []);

  return { clientIdFor, renewClientId };
}
