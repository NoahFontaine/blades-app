import { Stack, Title, Box } from "@mantine/core";
import TopBar from "./components/layout/TopBar";
import { useAuth } from "../authContext";
import Calendar from "./components/Calendar";

export default function Crew() {
  const { user } = useAuth();

  return (
    <Box style={{ minHeight: "100vh", background: "white", position: "relative" }}>
      <TopBar />
      <div style={{ height: 100 }} />
      <Stack p="xl" gap="xl">
        <div>
          <Title order={2}>Crew</Title>
        </div>
        <Calendar userEmail={user?.email} />
      </Stack>
    </Box>
  );
}
