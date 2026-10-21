import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** GitHub Pages sets BASE_PATH (e.g. /statement-desk/); local/preview use /. */
const base = process.env.BASE_PATH && process.env.BASE_PATH.length > 0
  ? process.env.BASE_PATH.endsWith("/")
    ? process.env.BASE_PATH
    : `${process.env.BASE_PATH}/`
  : "/";

export default defineConfig({
  base,
  plugins: [react()],
});
