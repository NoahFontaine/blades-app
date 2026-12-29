import { lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./Auth";
import { RequireAuth, SignedOutOnly } from "./Gates";
import LazyPage from "./LazyPage";
import { ProfileProvider } from "./Profile";
import SignOn from "./pages/SignOn";
import Home from "./pages/Home.jsx";
import CalendarCallback from "./pages/CalendarCallback.jsx";

const Workouts = lazy(() => import("./pages/Workouts.jsx"));
const Crew = lazy(() => import("./pages/Crew.jsx"));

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
                  <LazyPage key="workouts">
                    <Workouts />
                  </LazyPage>
                </RequireAuth>
              }
            />
            <Route
              path="/crew"
              element={
                <RequireAuth>
                  <LazyPage key="crew">
                    <Crew />
                  </LazyPage>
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
