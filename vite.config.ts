import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    // Tailwind v3 emits selectors that Lightning CSS cannot safely minify.
    // Esbuild preserves the generated CSS and matches the prior Vite behavior.
    cssMinify: "esbuild",
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
