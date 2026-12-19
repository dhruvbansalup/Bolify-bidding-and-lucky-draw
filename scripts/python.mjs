import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const windows = process.platform === "win32";
const local = fileURLToPath(
  new URL(
    windows ? "../.venv/Scripts/python.exe" : "../.venv/bin/python",
    import.meta.url,
  ),
);
const executable = existsSync(local) ? local : windows ? "python" : "python3";
const child = spawn(executable, process.argv.slice(2), {
  cwd: root,
  stdio: "inherit",
  shell: false,
});
child.on("error", (err) => {
  console.error(err.message);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
