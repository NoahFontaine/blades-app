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
  const latestLoad = useRef(0);
  const edits = useRef(0); // disconnections and changed settings

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    setError(null);
    try {
      const list = await kind.list();
      if (latestLoad.current === thisLoad) setConnections(list);
      return list;
    } catch (err) {
      if (latestLoad.current === thisLoad) setError(err);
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
      const editsBefore = edits.current;
      const results = await Promise.allSettled(providers.map((provider) => kind.sync(provider)));
      if (!mounted.current) return;
      setSyncing([]);

      const gone = results.some((r) => r.reason?.status === 404); // disconnected on another device
      if (gone || edits.current !== editsBefore) {
        // These results may bring back a removed connection or an old setting. Whatever the user is
        // doing now ends with loading the list too.
        if (!acting.current) load();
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

  /** Shows `change` at once and undoes it when `send`, which resolves to the connection, fails. */
  const update = (provider, action, change, send) =>
    run(provider, action, async () => {
      edits.current++;
      const before = connections.find((c) => c.provider === provider);
      replace(provider, change);
      try {
        replace(provider, await send());
      } catch (err) {
        const undo = Object.fromEntries(Object.keys(change).map((key) => [key, before[key]]));
        replace(provider, undo);
        throw err;
      }
      await load(); // makes an older answer that is still on its way obsolete
    });

  /** `onDone` is called once it is disconnected, not when that fails. */
  const disconnect = (provider, onDone) =>
    run(provider, "disconnect", async () => {
      await kind.disconnect(provider);
      edits.current++;
      onDone();
      onChanged();
      await load();
    });

  return { names, connections, error, busy, syncing, retry: open, connect, sync, update, disconnect };
}
