import { useCallback, useEffect, useRef, useState } from "react";
import { goToSite } from "../../../lib/navigation";
import { notifyError } from "../../../lib/notify";

const SYNC_AGAIN_MS = 15 * 60 * 1000;
const REFRESH_MS = 5 * 60 * 1000;

/**
 * The user's connections of one kind, CALENDARS or FITNESS. Healthy ones are synced when the page
 * opens, and when the tab is visible 15 minutes or more after that. `onChanged` is called when there
 * may be something new to load; with `reloadWhileOpen` also every 5 minutes while the tab is visible.
 */
export function useConnections(kind, onChanged) {
  const { names, reloadWhileOpen } = kind;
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
      const list = await kind.list();
      setConnections(list);
      return list;
    } catch (err) {
      setError(err);
      return null;
    }
  }, [kind]);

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
      const providers = list
        .filter((c) => c.configured && c.connected && !c.needs_reconnect && names[c.provider])
        .map((c) => c.provider);
      setSyncing(providers);
      const removalsBefore = removals.current;
      const results = await Promise.allSettled(providers.map((provider) => kind.sync(provider)));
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
      if (gone || results.some((r) => r.status === "fulfilled")) onChanged();
    } finally {
      opening.current = false;
    }
  }, [kind, names, load, onChanged]);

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
      if (reloadWhileOpen) onChanged();
      onVisible();
    }, REFRESH_MS);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [open, onChanged, reloadWhileOpen]);

  async function run(provider, action, work) {
    acting.current = true;
    setBusy(`${provider}/${action}`);
    try {
      await work();
    } catch (err) {
      notifyError(`Couldn't ${action} ${names[provider]}`, err);
      load(); // the connection itself may have changed, for example to "reconnect needed"
    } finally {
      acting.current = false;
      setBusy(null);
    }
  }

  const connect = (provider) =>
    run(provider, "connect", async () => goToSite((await kind.connect(provider)).connect_url));

  const sync = (provider) =>
    run(provider, "sync", async () => {
      replace(provider, await kind.sync(provider));
      onChanged();
    });

  /** `onDone` is called once it is disconnected, not when that fails. */
  const disconnect = (provider, onDone) =>
    run(provider, "disconnect", async () => {
      await kind.disconnect(provider);
      removals.current++;
      onDone();
      onChanged();
      await load();
    });

  return { names, connections, error, busy, syncing, retry: open, connect, sync, disconnect };
}
