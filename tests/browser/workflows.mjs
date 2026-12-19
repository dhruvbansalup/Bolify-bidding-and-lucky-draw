import { base, executablePath } from "./support.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath,
});
const h = await browser.newPage({ viewport: { width: 1440, height: 970 } });
const m = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
});
const errors = [];
for (const page of [h, m]) {
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
}
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const shot = async (p, n) => {
  await p.waitForTimeout(350);
  await p.screenshot({ path: ".checks/v2-" + n + ".png" });
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
};
try {
  const setup = (await (await h.request.get(base + "/api/home")).json()).setup;
  const login = await h.request.post(base + "/api/host", {
    data: { setup, name: "Test Host", password: "temporary-test-host" },
  });
  assert.equal(login.status(), 200);
  const phone = "8" + String(Date.now()).slice(-9);
  const add = await (
    await h.request.post(base + "/api/members", {
      data: { name: "Aarav Verma", phone },
    })
  ).json();
  const group = "Weekend " + phone.slice(-4);
  await h.goto(base);
  await click(h, "Groups");
  await click(h, "New group");
  await h.locator("[name=name]").fill(group);
  await h.locator(".selectlist label").last().locator("input").check();
  await h.locator("dialog button.primary").click();
  await h
    .locator(".groupRow")
    .filter({ hasText: group })
    .getByRole("button", { name: "New auction" })
    .click();
  await h.locator("input[name=hidden]").check();
  await h.locator("input[name=buffer]").fill("15");
  await shot(h, "create");
  await click(h, "Start auction");
  await h.locator(".score").waitFor();
  const token = h.url().split("/").pop();
  const path = base + "/api/rooms/" + token;
  const room = async () =>
    await (await h.request.get(path + "?host=true")).json();
  const original = await room();
  if (!original.pool.some((p) => p.id === add.id)) {
    await click(h, "Add members");
    const inputs = await h
      .locator(".selectlist label")
      .filter({ hasText: phone.slice(-4) })
      .locator("input");
    await inputs.check();
    await h.locator("dialog .primary").click();
    await h.locator("dialog").waitFor({ state: "detached" });
  }
  await m.goto(base + "/b/" + token);
  await m.locator("[name=phone]").fill(phone);
  await m.locator("[type=password]").fill(add.pin);
  await click(m, "Join auction");
  await m.locator(".bidbox .primary").click();
  await m.locator("dialog .primary").click();
  await h.locator(".bidrow").waitFor();
  assert.equal((await room()).end, original.end + 15);
  assert(!(await m.locator("body").innerText()).includes("Aarav"));
  await click(m, "हिन्दी");
  await shot(m, "hindi");
  await click(h, "Add time");
  await h.locator("dialog .primary").click();
  await h.locator("dialog").waitFor({ state: "detached" });
  assert.equal((await room()).end, original.end + 75);
  await shot(h, "room");
  await h.locator(".bidrow button").first().click();
  await h.locator("input[name=reason]").fill("Accidental entry");
  await h.locator("dialog .primary").click();
  await m.locator(".reversed").waitFor();
  await m.locator(".bidbox .primary").click();
  await m.locator("dialog .primary").click();
  await h.locator(".bidrow.highest").waitFor();
  await click(h, "End auction");
  await h.locator("dialog .primary").click();
  await m.getByText("अंतिम हिसाब").waitFor();
  assert((await m.locator("body").innerText()).includes("Aarav"));
  await shot(m, "final");
  assert.deepEqual(errors, []);
  console.log(
    "Groups, hidden names, live controls, Hindi, re-bid and final reveal passed",
  );
} catch (e) {
  console.log(
    await h.locator("body").innerText(),
    await m.locator("body").innerText(),
  );
  throw e;
} finally {
  await browser.close();
}
