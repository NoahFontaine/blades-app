import { Text } from "@mantine/core";
import { useProfile } from "../../profileContext";
import LoadError from "./LoadError";
import TeamPastWorkouts from "./teamWorkoutComponents/TeamPastWorkouts";
import TeamStats from "./teamWorkoutComponents/TeamStats";
import { useWorkouts } from "./useWorkouts";

const LIMIT = 1000; // the API's maximum

export default function TeamWorkouts() {
  const { profile, isCoach } = useProfile();
  const scope = isCoach ? "all" : "squad";
  const { workouts, loading, error, retry } = useWorkouts(
    scope,
    isCoach ? "all" : profile.squad,
    LIMIT
  );

  if (!isCoach && !profile.squad) {
    return <Text c="dimmed" size="sm">Pick a squad in your profile to see team workouts.</Text>;
  }
  if (error) {
    return <LoadError title="Couldn't load team workouts" message={error.message} onRetry={retry} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {workouts.length === LIMIT && (
        <Text c="dimmed" size="sm">Showing the latest {LIMIT} workouts only.</Text>
      )}
      <TeamPastWorkouts
        label={isCoach ? "All squads" : `Squad: ${profile.squad}`}
        workouts={workouts}
        loading={loading}
      />
      {!loading && <TeamStats workouts={workouts} />}
    </div>
  );
}
