import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

function offlineShell(): Plugin {
  return {
    name: "sike-offline-shell",
    apply: "build",
    async writeBundle({ dir }) {
      if (!dir) throw new Error("client build needs an output directory");
      const entries = await readdir(dir, { recursive: true, withFileTypes: true });
      const files = entries.filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name));
      const workerPath = join(dir, "sw.js");
      const urls: string[] = [];
      const hash = createHash("sha256");
      for (const file of files.sort()) {
        const url = file.slice(dir.length);
        hash.update(url).update(await readFile(file));
        if (file !== workerPath) urls.push(url);
      }
      const worker = (await readFile(workerPath, "utf8"))
        .replace("const precache = []", () => "const precache = " + JSON.stringify(urls))
        .replace("sike-shell-dev", "sike-shell-" + hash.digest("hex").slice(0, 16));
      await writeFile(workerPath, worker);
    },
  };
}

export default defineConfig({
  esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  plugins: [tailwindcss(), offlineShell()],
});
