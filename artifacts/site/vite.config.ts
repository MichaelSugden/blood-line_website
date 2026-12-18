import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ isSsrBuild }) => ({
  root: import.meta.dirname,
  plugins: [react(), tailwindcss()],
  // Source maps for the server bundle only; none are published with the client assets.
  build: { sourcemap: Boolean(isSsrBuild) },
}));
