import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// When the Node.js backend exists, requests to /api go to it (see src/services/api.js)
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:5000" } },
});
