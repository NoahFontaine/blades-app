import { useCallback, useEffect, useRef, useState } from "react";
import { connectCalendar, disconnectCalendar, listConnections, syncCalendar } from "../../../api";
import { PROVIDER_NAMES } from "../../../lib/calendarCallback";
import { goToSite } from "../../../lib/navigation";
import { notifyError } from "../../../lib/notify";

const SYNC_AGAIN_MS = 15 * 60 * 1000;
const REFRESH_MS = 5 * 60 * 1000;

const isHealthy = (c) => c.configured && c.connected && !c.needs_reconnect && PROVIDER_NAMES[c.provider];

/**
 * The user's calendar connections. Healthy ones are synced when the calendar opens, and when the tab
 * is visible 15 minutes or more after that. While it stays visible, events are also reloaded every
 * 5 minutes to show what the API synced or squad mates changed. `onEventsChanged` is called when events may have changed.
 */
export function useConnections(onEventsChanged) {
  const [connections, setConnections] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // what the user started, for example "google/sync"
  const [syncing, setSyncing] = useState([]); // providers being synced automatically
  const mounted = useRef(false);
  const acting = useRef(false); // the same as `busy`, but up to date in running work
  const opening = useRef(false);
  const lastAutoSync = useRef(-Infinity);
  const removals = useRef(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await listConnections();
      setConnections(list);
      return list;
    } catch (err) {
      setError(err);
      return null;
    }
  }, []);

  const replace = (provider, change) =>
    setConnections((list) => list.map((c) => (c.provider === provider ? { ...c, ...change } : c)));

  /** Loads the connections and syncs the healthy ones. Failures only show in the panel. */
  const open = useCallback(async () => {
    if (opening.current || acting.current) return;
    opening.current = true;
    try {
      const list = await load();
      // The user may have left, or started something, in the meantime.
      if (!list || !mounted.current || acting.current) return;
      lastAutoSync.current = Date.now();
      const providers = list.filter(isHealthy).map((c) => c.provider);
      setSyncing(providers);
      const removalsBefore = removals.current;
      const results = await Promise.allSettled(providers.map(syncCalendar));
      if (!mounted.current) return;
      setSyncing([]);

      const gone = results.some((r) => r.reason?.status === 404); // disconnected on another device
      if (gone || removals.current !== removalsBefore) {
        load(); // these results may bring back a connection that no longer exists
      } else {
        results.forEach(({ value, reason }, i) =>
          replace(providers[i], value ?? { last_error: reason.message })
        );
      }
      if (gone || results.some((r) => r.status === "fulfilled")) onEventsChanged();
    } finally {
      opening.current = false;
    }
  }, [load, onEventsChanged]);

  useEffect(() => {
    mounted.current = true;
    open();
    const isVisible = () => document.visibilityState === "visible";
    function onVisible() {
      const due = Date.now() - lastAutoSync.current >= SYNC_AGAIN_MS;
      if (isVisible() && due) open();
    }
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => {
      if (!isVisible()) return;
      onEventsChanged();
      onVisible();
    }, REFRESH_MS);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [open, onEventsChanged]);

  async function run(provider, action, work) {
    acting.current = true;
    setBusy(`${provider}/${action}`);
    try {
      await work();
    } catch (err) {
      notifyError(`Couldn't ${action} ${PROVIDER_NAMES[provider]}`, err);
      load(); // the connection itself may have changed, for example to "reconnect needed"
    } finally {
      acting.current = false;
      setBusy(null);
    }
  }

  const connect = (provider) =>
    run(provider, "connect", async () => goToSite((await connectCalendar(provider)).connect_url));

  const sync = (provider) =>
    run(provider, "sync", async () => {
      replace(provider, await syncCalendar(provider));
      onEventsChanged();
    });

  /** `onDone` is called once it is disconnected, not when that fails. */
  const disconnect = (provider, onDone) =>
    run(provider, "disconnect", async () => {
      await disconnectCalendar(provider);
      removals.current++;
      onDone();
      onEventsChanged();
      await load();
    });

  return { connections, error, busy, syncing, retry: open, connect, sync, disconnect };
}
