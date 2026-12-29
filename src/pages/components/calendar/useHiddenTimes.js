import { useCallback, useEffect, useRef, useState } from "react";
import { listHiddenTimes, restoreHiddenTime } from "../../../api";
import { fromApi } from "../../../lib/calendarEvents";
import { notifyError } from "../../../lib/notify";

/** The user's own hidden times, by start. `onRestored` is called when a time shows again. */
export function useHiddenTimes(onRestored) {
  const [times, setTimes] = useState([]);
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(null); // an id
  const latestLoad = useRef(0);

  const reload = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    try {
      const list = await listHiddenTimes();
      if (latestLoad.current !== thisLoad) return; // may lack a change made since
      setTimes(list.map(fromApi));
      setError(null);
    } catch (err) {
      if (latestLoad.current === thisLoad) setError(err);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function restore(id) {
    setRestoring(id);
    try {
      await restoreHiddenTime(id).catch((err) => {
        if (err.status !== 404) throw err; // already restored, for example in another tab
      });
      setTimes((list) => list.filter((time) => time.id !== id));
      onRestored();
      reload();
    } catch (err) {
      notifyError("Couldn't restore that time", err);
    } finally {
      setRestoring(null);
    }
  }

  return { times, error, restoring, reload, restore };
}
