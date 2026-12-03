import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  server: { host: true, port: 5174 },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] },
});
