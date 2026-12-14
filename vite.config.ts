import { defineConfig } from "vite";
import { resolve } from "node:path";

// Relative asset paths: the same build runs at a domain root, under a sub-path, or as a private preview page.
// Two pages: the site, and the brain viewer (opened from the cockpit; its data comes only from /api/brain).
export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, "index.html"), brain: resolve(__dirname, "brain.html") },
    },
  },
});
