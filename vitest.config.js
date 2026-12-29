import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.js",
    restoreMocks: true,
    unstubEnvs: true,
    // Fixed values, so tests never pick up a real .env
    env: {
      VITE_API_BASE: "http://api.test",
      VITE_API_KEY: "test-key",
      VITE_AUTH_DOMAIN: "test.invalid",
      VITE_PROJECT_ID: "test",
      VITE_APP_ID: "test",
      VITE_FIREBASE_AUTH_EMULATOR_URL: "",
    },
  },
});
