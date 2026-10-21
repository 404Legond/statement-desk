import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { versionPlugin } from "./scripts/vite-version-plugin.ts";

/** GitHub Pages sets BASE_PATH (e.g. /statement-desk/); local/preview use /. */
const base = process.env.BASE_PATH && process.env.BASE_PATH.length > 0
  ? process.env.BASE_PATH.endsWith("/")
    ? process.env.BASE_PATH
    : `${process.env.BASE_PATH}/`
  : "/";

/** Production builds bump the ordered build number for the update prompt. */
const bump = process.env.SD_BUMP_BUILD === "1" || process.argv.includes("build");

export default defineConfig({
  base,
  plugins: [react(), versionPlugin({ bump })],
});
