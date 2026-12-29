import { useCallback, useEffect, useState } from "react";
import { listWorkouts } from "../../api";

/**
 * Loads workouts for one scope. `key` names whose workouts these are: when it changes they are
 * fetched again, and null means there is nothing to load.
 */
export function useWorkouts(scope, key, limit) {
  const [state, setState] = useState({ key: null, workouts: [], error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key == null) return;
    let cancelled = false;
    listWorkouts({ scope, limit }).then(
      (workouts) => !cancelled && setState({ key, workouts, error: null }),
      (error) => !cancelled && setState({ key, workouts: [], error })
    );
    return () => {
      cancelled = true;
    };
  }, [scope, key, limit, attempt]);

  const setWorkouts = useCallback(
    (change) => setState((prev) => ({ ...prev, workouts: change(prev.workouts) })),
    []
  );
  const retry = useCallback(() => {
    setState({ key: null, workouts: [], error: null });
    setAttempt((n) => n + 1);
  }, []);

  const current = state.key === key;
  return {
    workouts: current ? state.workouts : [],
    error: current ? state.error : null,
    loading: key != null && !current,
    setWorkouts,
    retry,
  };
}
