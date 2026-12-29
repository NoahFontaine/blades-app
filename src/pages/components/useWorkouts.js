import { useCallback, useEffect, useRef, useState } from "react";
import { listWorkouts } from "../../api";

/**
 * Loads workouts for one scope. `key` names whose workouts these are: when it changes they are
 * fetched again, and null means there is nothing to load.
 */
export function useWorkouts(scope, key, limit) {
  const [state, setState] = useState({ key: null, workouts: [], error: null });
  const latestLoad = useRef(0);
  const changes = useRef(0);

  /** Loads without hiding what is shown. When that fails, the workouts already shown stay. */
  const refresh = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    const isCurrent = () => latestLoad.current === thisLoad;
    if (key == null) return;
    try {
      let workouts, before;
      do {
        before = changes.current;
        workouts = await listWorkouts({ scope, limit });
        // An answer that raced with a finished change may be missing it.
      } while (isCurrent() && before !== changes.current);
      if (isCurrent()) setState({ key, workouts, error: null });
    } catch (error) {
      if (isCurrent()) {
        setState((prev) => (prev.key === key && !prev.error ? prev : { key, workouts: [], error }));
      }
    }
  }, [scope, key, limit]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /** For a change that the server has made. */
  const setWorkouts = useCallback((change) => {
    changes.current++;
    setState((prev) => ({ ...prev, workouts: change(prev.workouts) }));
  }, []);
  const retry = useCallback(() => {
    setState({ key: null, workouts: [], error: null });
    refresh();
  }, [refresh]);

  const current = state.key === key;
  return {
    workouts: current ? state.workouts : [],
    error: current ? state.error : null,
    loading: key != null && !current,
    setWorkouts,
    refresh,
    retry,
  };
}
