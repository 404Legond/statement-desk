/**
 * Emits ordered build metadata for the update prompt.
 * - Reads/increments build-number.json on production builds
 * - Writes public/version.json (dev) and dist/version.json (build)
 * - Injects VITE_APP_BUILD / VITE_APP_VERSION into the client
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

type Meta = { build: number; version: string };

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD_FILE = join(root, "build-number.json");

function readMeta(): Meta {
  try {
    const o = JSON.parse(readFileSync(BUILD_FILE, "utf8")) as Partial<Meta>;
    return {
      build: Number(o.build) || 1,
      version: String(o.version || "0.1.0"),
    };
  } catch {
    return { build: 1, version: "0.1.0" };
  }
}

function writeMeta(meta: Meta) {
  writeFileSync(BUILD_FILE, `${JSON.stringify(meta, null, 2)}\n`);
}

function writeVersionJson(dir: string, meta: Meta) {
  mkdirSync(dir, { recursive: true });
  const payload = {
    build: meta.build,
    version: meta.version,
    builtAt: new Date().toISOString(),
  };
  writeFileSync(join(dir, "version.json"), `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
}

export function versionPlugin({ bump = false }: { bump?: boolean } = {}): Plugin {
  let meta = readMeta();
  let bumped = false;

  const ensureBumped = () => {
    if (!bump || bumped) return meta;
    bumped = true;
    meta = { ...meta, build: Number(meta.build || 0) + 1 };
    try {
      const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version?: string };
      if (pkg.version) meta.version = String(pkg.version);
    } catch {
      /* ignore */
    }
    writeMeta(meta);
    writeVersionJson(join(root, "public"), meta);
    return meta;
  };

  if (!bump) writeVersionJson(join(root, "public"), meta);

  return {
    name: "sd-version",
    config() {
      const m = bump ? ensureBumped() : meta;
      return {
        define: {
          "import.meta.env.VITE_APP_BUILD": JSON.stringify(String(m.build)),
          "import.meta.env.VITE_APP_VERSION": JSON.stringify(String(m.version)),
        },
      };
    },
    buildStart() {
      if (bump) ensureBumped();
    },
    closeBundle() {
      writeVersionJson(join(root, "dist"), meta);
    },
  };
}
