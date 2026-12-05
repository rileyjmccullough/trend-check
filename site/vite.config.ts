import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base: "./" makes the built site work from any folder or GitHub Pages URL.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
});
