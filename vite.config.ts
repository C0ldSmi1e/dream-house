import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// ChatGPT loads the screen as one HTML string, so everything is inlined.
// cssTarget keeps light-dark(), so the screen can follow ChatGPT's theme.
export default defineConfig({
  root: "src/ui",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "../../dist", emptyOutDir: true, cssTarget: "chrome123" },
});
