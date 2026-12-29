import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./Auth";
import { RequireAuth, SignedOutOnly } from "./Gates";
import { ProfileProvider } from "./Profile";
import SignOn from "./pages/SignOn";
import Home from "./pages/Home.jsx";
import Workouts from "./pages/Workouts.jsx";
import Crew from "./pages/Crew.jsx";
import CalendarCallback from "./pages/CalendarCallback.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProfileProvider>
          <Routes>
            <Route path="/" element={<Navigate to="/home" replace />} />
            <Route
              path="/signin"
              element={
                <SignedOutOnly>
                  <SignOn />
                </SignedOutOnly>
              }
            />
            <Route
              path="/home"
              element={
                <RequireAuth>
                  <Home />
                </RequireAuth>
              }
            />
            <Route
              path="/workouts"
              element={
                <RequireAuth>
                  <Workouts />
                </RequireAuth>
              }
            />
            <Route
              path="/crew"
              element={
                <RequireAuth>
                  <Crew />
                </RequireAuth>
              }
            />
            <Route
              path="/calendar/callback/:provider"
              element={
                <RequireAuth>
                  <CalendarCallback />
                </RequireAuth>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ProfileProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
