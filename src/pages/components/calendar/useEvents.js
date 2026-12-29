import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createEvent, deleteEvent, listEvents, updateEvent } from "../../../api";
import { fromApi } from "../../../lib/calendarEvents";
import { addDays, toOffsetIso } from "../../../lib/dates";

/** Shows unfinished changes on top of what the server last returned. */
function withPending(events, pending) {
  return pending.reduce((list, { type, id, event }) => {
    if (type === "create") return [...list, event];
    if (type === "delete") return list.filter((e) => e.id !== id);
    return list.map((e) => (e.id === id ? { ...e, ...event } : e));
  }, events);
}

/**
 * The events of one week. `scope` and `squad` are as in GET /events; a null scope loads nothing.
 * Changes show at once. When one fails it disappears again and the returned promise rejects.
 */
export function useEvents({ weekStart, scope, squad, owner }) {
  const [state, setState] = useState({ view: null, events: [] });
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const latestLoad = useRef(0);
  const changes = useRef(0);
  const view = scope && `${scope}/${squad ?? ""}`;

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    const isCurrent = () => latestLoad.current === thisLoad;
    setError(null);
    if (!view) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let events, before;
      do {
        before = changes.current;
        events = await listEvents({
          from: toOffsetIso(weekStart),
          to: toOffsetIso(addDays(weekStart, 7)),
          scope,
          squad,
        });
        // An answer that raced with a finished change may be missing it.
      } while (isCurrent() && before !== changes.current);
      if (isCurrent()) setState({ view, events: events.map(fromApi) });
    } catch (err) {
      if (isCurrent()) setError(err);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [view, weekStart, scope, squad]);

  // `refresh` always reloads what is visible when it is called. Work that started earlier, such as a
  // sync, may hold on to it while the user moves to another week or view.
  const currentLoad = useRef(load);
  useEffect(() => {
    currentLoad.current = load;
    load(); // also makes a running load for the previous week or view obsolete
  }, [load]);
  const refresh = useCallback(() => currentLoad.current(), []);

  const actions = useMemo(() => {
    async function change(operation, send, apply) {
      setPending((list) => [...list, operation]);
      try {
        const result = await send();
        changes.current++;
        setState((prev) => ({ ...prev, events: apply(prev.events, result) }));
      } finally {
        setPending((list) => list.filter((other) => other !== operation));
      }
    }

    return {
      create: (body) =>
        change(
          {
            type: "create",
            event: {
              ...fromApi(body),
              id: `pending-${body.client_id}`,
              user: owner,
              source: "manual",
              editable: false,
            },
          },
          () => createEvent(body),
          (events, saved) => [...events.filter((e) => e.id !== saved.id), fromApi(saved)]
        ),
      update: (id, body) =>
        change(
          { type: "update", id, event: "start" in body ? fromApi(body) : body },
          () => updateEvent(id, body),
          (events, saved) => events.map((e) => (e.id === id ? fromApi(saved) : e))
        ),
      remove: (id) =>
        change(
          { type: "delete", id },
          () =>
            deleteEvent(id).catch((err) => {
              if (err.status !== 404) throw err; // already deleted elsewhere
            }),
          (events) => events.filter((e) => e.id !== id)
        ),
    };
  }, [owner]);

  const events = useMemo(
    () => withPending(state.view === view ? state.events : [], pending),
    [state, view, pending]
  );
  return { events, loading, error, refresh, ...actions };
}
