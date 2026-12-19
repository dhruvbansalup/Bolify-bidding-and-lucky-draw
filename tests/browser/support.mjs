import assert from "node:assert/strict";
export const base = process.env.BOLIFY_TEST_URL;
assert.match(
  base || "",
  /^http:\/\/127\.0\.0\.1:\d+$/,
  "Start the private browser test server with python tests/browser/run.py",
);
export const executablePath =
  process.env.CHROME_PATH ||
  (process.platform === "win32"
    ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
    : "/usr/bin/google-chrome");
export const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
