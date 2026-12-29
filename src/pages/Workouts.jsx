import { lazy, useState } from "react";
import { Box, Container, UnstyledButton, useMantineTheme, rem } from "@mantine/core";
import TopBar from "./components/layout/TopBar";
import MyWorkouts from "./components/MyWorkouts";
import LazyPage from "../LazyPage";

const TeamWorkouts = lazy(() => import("./components/TeamWorkouts")); // with the charts

export default function Workouts() {
  const [view, setView] = useState("my");
  const theme = useMantineTheme();

  const Pill = ({ value, label }) => {
    const active = view === value;
    return (
      <UnstyledButton
        role="tab"
        aria-selected={active}
        onClick={() => setView(value)}
        style={{
          flex: "0 0 auto",
          padding: "1.3rem 1.3rem",
          borderRadius: "999px",
          fontSize: rem(18),
          fontWeight: 600,
          lineHeight: 1,
          cursor: "pointer",
          backgroundColor: active
            ? value === "my"
              ? "transparent"
              : theme.colors.blue[7] // : theme.colors.indigo[0]
            : "white",
          border: active
            ? value === "my"
              ? `2px solid ${theme.colors.teal[7]}`
              : "2px solid transparent" // : `2px solid ${theme.colors.indigo[7]}`
            : "2px solid transparent",
          color: active
            ? value === "my"
              ? theme.colors.teal[7]
              : "white" // : theme.colors.indigo[7]
            : theme.colors.gray[7],
          transition: "background-color 120ms, border-color 120ms, color 120ms",
        }}
        onMouseEnter={(e) => {
          if (!active) {
            if (value === "my") {
              e.currentTarget.style.backgroundColor = theme.colors.teal[0];
            } else {
              e.currentTarget.style.backgroundColor = theme.colors.blue[0];
            }
          }
        }}
        onMouseLeave={(e) => {
          if (!active) e.currentTarget.style.backgroundColor = "white";
        }}
      >
        {label}
      </UnstyledButton>
    );
  };

  return (
    <Box
      style={{
        minHeight: "100vh",
        backgroundColor: "white",
        position: "relative",
      }}
    >
      <TopBar />

      <Container fluid py="lg" px="lg">
        <Box
          role="tablist"
          aria-label="Workout views"
          style={{
            position: "relative",
            width: "100vw",
            maxWidth: "100%",
            height: "3.6rem",
            margin: "1rem auto 2.5rem",
          }}
        >
          {/* Center vertical divider */}
          <Box
            aria-hidden="true"
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: "translate(-50%, -50%)",
              width: "2px",
              height: "2.5rem",
              backgroundColor: theme.colors.gray[3],
              borderRadius: "1px",
            }}
          />
          {/* My Workouts pill at 35% */}
          <Box
            style={{
              position: "absolute",
              left: "35%",
              top: "50%",
              transform: "translate(-50%, -50%)",
            }}
          >
            <Pill value="my" label="My Workouts" />
          </Box>
          {/* Team Workouts pill at 65% */}
          <Box
            style={{
              position: "absolute",
              left: "65%",
              top: "50%",
              transform: "translate(-50%, -50%)",
            }}
          >
            <Pill value="team" label="Team Workouts" />
          </Box>
        </Box>

        <Box role="tabpanel" hidden={view !== "my"}>
          {view === "my" && <MyWorkouts />}
        </Box>
        <Box role="tabpanel" hidden={view !== "team"}>
          {view === "team" && (
            <LazyPage>
              <TeamWorkouts />
            </LazyPage>
          )}
        </Box>
      </Container>
    </Box>
  );
}
