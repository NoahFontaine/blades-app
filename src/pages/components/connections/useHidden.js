import { useCallback, useEffect, useRef, useState } from "react";
import { notifyError } from "../../../lib/notify";

/**
 * What the user has removed from Blades. `list` and `restore` are the API calls and may not change.
 * `onRestored` is called when something shows again.
 */
export function useHidden({ list, restore: send, onRestored, errorTitle }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(null); // an id
  const latestLoad = useRef(0);

  const reload = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    try {
      const loaded = await list();
      if (latestLoad.current !== thisLoad) return; // may lack a change made since
      setItems(loaded);
      setError(null);
    } catch (err) {
      if (latestLoad.current === thisLoad) setError(err);
    }
  }, [list]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function restore(id) {
    setRestoring(id);
    try {
      await send(id).catch((err) => {
        if (err.status !== 404) throw err; // already restored, for example in another tab
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
      onRestored();
      reload();
    } catch (err) {
      notifyError(errorTitle, err);
    } finally {
      setRestoring(null);
    }
  }

  return { items, error, restoring, reload, restore };
}
