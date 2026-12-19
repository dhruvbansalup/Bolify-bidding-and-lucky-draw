import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { base, click, executablePath } from "./support.mjs";

const browser = await chromium.launch({ executablePath });
const h = await browser.newPage({ viewport: { width: 1240, height: 920 } });
const m = await browser.newPage({ viewport: { width: 360, height: 800 } });
const errors = [];
for (const page of [h, m]) {
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
}
const password = "temporary-test-host";
const next = "temporary-test-updated";
const dialog = h.getByRole("dialog");
const ok = async (response) => {
  assert(response.ok(), String(response.status()));
  return response.json();
};
const request = async (path, data) =>
  ok(await h.request.post(base + path, { data }));
const shot = async (name) => {
  await h.waitForTimeout(350);
  await h.screenshot({ path: ".checks/" + name + ".png", fullPage: true });
  assert(
    await h.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
};
try {
  const { setup } = await ok(await h.request.get(base + "/api/home"));
  await request("/api/host", { password, setup, name: "Host" });
  const people = [];
  for (const [i, name] of ["Ira Kapoor", "Neel Das"].entries()) {
    const phone = "888890000" + i;
    people.push({ ...(await request("/api/members", { phone, name })), phone });
  }
  const { token } = await request("/api/rooms", {
    name: "Morning circle",
    pool: people.map((p) => p.id),
    seconds: 500,
    keep: 10,
    value: 100000,
    minimum: 5000,
    step: 500,
    hidden: true,
  });
  const path = "/api/rooms/" + token;
  const state = async () => ok(await h.request.get(base + path + "?host=true"));
  await h.goto(base + "/#room/" + token);
  await ok(
    await m.request.post(base + path + "/join", {
      data: { phone: people[0].phone, pin: people[0].pin },
    }),
  );
  await m.goto(base + "/b/" + token);
  await h.locator(".presence.online").waitFor();
  assert.equal(await h.locator(".presence").count(), 2);
  await click(m, "Stop bidding");
  await click(m, "Confirm stop");
  await click(h, "Resume bidding for Ira Kapoor");
  await click(dialog, "Cancel");
  assert.equal((await state()).remaining, 1);
  await click(h, "Resume bidding for Ira Kapoor");
  await click(dialog, "Resume bidding");
  await m.locator(".bidbox .primary").click();
  await click(m, "Confirm ₹5,500");
  await h.locator(".bidrow").waitFor();
  await h.getByLabel("Filter members").selectOption("none");
  await h.locator(".roster").getByText("Neel Das").waitFor();
  assert.equal(await h.locator(".roster .listrow").count(), 1);
  await h.getByLabel("Filter members").selectOption("all");
  await click(h, "Stop bidding for Ira Kapoor");
  await click(dialog, "Confirm stop");
  await click(h, "Stop bidding for Neel Das");
  await click(dialog, "Confirm stop");
  await h.getByText("Final settlement").waitFor();
  await click(h, "Reopen auction");
  await dialog.getByLabel("Seconds to add").fill("300");
  await click(dialog, "Resume auction");
  await m.locator(".bidbox").waitFor();
  assert.equal((await state()).remaining, 2);
  await click(h, "Activity");
  await h.getByText(/Previous winner/).waitFor();
  await shot("reopened-host");
  await click(h, "End auction");
  await click(dialog, "End auction");
  await h.getByText("Final settlement").waitFor();
  await click(h, "Expire link now");
  await click(dialog, "Expire link now");
  await m.getByText("Link unavailable").waitFor();
  await h.getByLabel("Search history").fill("Morning circle");
  await h.locator(".archiveRow").getByText("Morning circle").waitFor();
  await h.setViewportSize({ width: 360, height: 800 });
  await shot("mobile-archive");
  await h.locator(".archiveRow").click();
  await h.getByText("Only you can see this record").waitFor();
  await click(h, "हिन्दी");
  await shot("mobile-record-hi");
  await click(h, "English");
  await click(h, "Reopen auction");
  await click(dialog, "Resume auction");
  await h.getByText(/New invitation ready/).waitFor();
  const current = await state();
  assert.notEqual(current.invitation, token);
  assert.equal((await m.request.get(base + path)).status(), 410);
  await m.goto(base + "/b/" + current.invitation);
  await m.locator(".bidbox .primary").click();
  await click(m, "Confirm ₹6,000");
  await h.locator(".score").getByText("₹6,000", { exact: true }).waitFor();
  await click(h, "End auction");
  await click(dialog, "End auction");
  await h.getByText("Final settlement").waitFor();
  await click(h, "Delete permanently");
  await dialog.getByLabel("Current password").fill(password);
  await click(dialog, "Confirm deletion");
  await h.getByLabel("Search history").fill("Morning circle");
  await h.getByText("No matching auctions.").waitFor();
  assert.equal((await h.request.get(base + path + "?host=true")).status(), 410);
  await click(h, "Account");
  await click(h, "Change password");
  await dialog.getByLabel("Current password").fill(password);
  await dialog.getByLabel("New password", { exact: true }).fill(next);
  await dialog.getByLabel("Confirm new password").fill(next);
  await click(dialog, "Save password");
  await h.getByText(/Password updated/).waitFor();
  await h.locator("input[name=password]").fill(next);
  await h.locator("form button.primary").click();
  await h.getByRole("button", { name: "Account", exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Host restoration, presence, reopen, archive, new invitation, deletion and password rotation passed",
  );
} catch (error) {
  console.log(errors);
  console.log((await h.locator("body").innerText()).slice(0, 1300));
  await h.screenshot({ path: ".checks/host-failure.png" });
  throw error;
} finally {
  await browser.close();
}
