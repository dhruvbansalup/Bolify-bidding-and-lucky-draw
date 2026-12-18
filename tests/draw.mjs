import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
try {
  const base = "http://127.0.0.1:8092";
  const host = await browser.newContext();
  await host.request.post(base + "/api/host", {
    data: { password: "temporary-test-host" },
  });
  const members = (await (await host.request.get(base + "/api/home")).json())
    .members;
  const r = await host.request.post(base + "/api/rooms", {
    data: {
      name: "Test draw",
      value: 100000,
      minimum: 5000,
      step: 500,
      seconds: 10,
      keep: 5,
      pool: members.map((m) => m.id),
    },
  });
  const room = await r.json();
  const member = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const path = base + "/api/rooms/" + room.token;
  const req = await (
    await member.request.post(path + "/join", {
      data: { phone: members[0].phone },
    })
  ).json();
  await host.request.post(path + "/entry/" + req.key + "/approved");
  await member.request.post(path + "/entry/" + req.key + "/check");
  await member.goto(base + "/b/" + room.token);
  await member.getByLabel("Optional number").fill("17");
  await member.getByText("Submit", { exact: true }).click();
  await member.getByText("Your number is sealed.").waitFor();
  console.log("Number entry passed");
  await member
    .getByText("Verify draw", { exact: true })
    .click({ timeout: 45000 });
  await member.locator("[role=status]").waitFor({ timeout: 11000 });
  console.log(await member.locator("[role=status]").innerText());
  const state = await (await member.request.get(path)).json();
  console.log(
    "Receipt",
    state.result.receipt.source,
    state.result.payout,
    state.result.receipt.crowd,
  );
  assert.equal(state.result.payout, 95000);
  assert.equal(state.result.receipt.crowd, 17);
  await member.screenshot({ path: ".checks/draw.png", fullPage: true });
} finally {
  await browser.close();
}
