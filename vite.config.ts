import { defineConfig } from "vite";

// Produce a static site with relative asset paths so it runs correctly when
// served from the root of any static file server (and from subpaths too).
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    target: "es2020",
    assetsInlineLimit: 0,
  },
});
