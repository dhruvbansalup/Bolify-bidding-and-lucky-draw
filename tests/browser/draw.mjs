import { base, executablePath } from "./support.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath,
});
try {
  const host = await browser.newContext();

  const ok = async (response) => {
    assert(response.ok(), "HTTP " + response.status() + " " + response.url());
    return response.json();
  };
  const post = async (path, data) =>
    ok(await host.request.post(path, { data }));
  const { setup } = await ok(await host.request.get(base + "/api/home"));
  await post(base + "/api/host", {
    setup,
    name: "Host",
    password: "temporary-test-host",
  });
  const members = [];
  for (const [i, name] of [
    "Kavya Rao",
    "Nisha Shah",
    "Arjun Singh",
    "Imran Ali",
    "Riya Patel",
    "Manav Das",
    "Anu Roy",
    "Om Joshi",
  ].entries()) {
    const phone = "909333000" + i;
    members.push({
      ...(await post(base + "/api/members", { phone, name })),
      phone,
    });
  }
  const room = await post(base + "/api/rooms", {
    name: "Sunday circle",
    value: 100000,
    minimum: 5000,
    step: 500,
    seconds: 600,
    keep: 5,
    pool: members.map((m) => m.id),
  });
  const h = await host.newPage();
  await h.goto(base + "/#room/" + room.token);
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

  const stateOf = async () => ok(await host.request.get(path + "?host=true"));
  const control = (kind, params = {}) =>
    post(path + "/control", {
      kind,
      key: crypto.randomUUID(),
      cycle: 0,
      ...params,
    });
  h.setDefaultTimeout(12000);
  member.setDefaultTimeout(12000);
  await h
    .getByRole("button", { name: "Bid for Nisha Shah", exact: true })
    .click();
  await h.locator(".hostOffer .primary").click();
  assert.equal((await stateOf()).bids.length, 0);
  await h.screenshot({
    path: ".checks/host-offer.png",
    animations: "disabled",
  });
  await h.getByRole("button", { name: "Confirm ₹5,500", exact: true }).click();
  await member.locator(".byHost").first().waitFor();
  const [bid] = (await stateOf()).bids;
  assert.equal(bid.member, members[1].id);
  assert.equal(bid.via_host, true);
  await control("reverse", { bid_id: bid.id, reason: "Test correction" });
  await control("finish");
  const scheduled = await stateOf();
  assert.equal(scheduled.draw.cutoff, scheduled.end + 120);
  await h.locator('[data-phase="waiting"]').waitFor();
  await h.screenshot({ path: ".checks/wheel.png" });
  await member.locator('[data-phase="waiting"]').waitFor();
  await member.screenshot({ path: ".checks/mobile-wheel.png" });
  assert.equal(await member.getByText("Start draw now").count(), 0);
  await member.getByLabel("Optional number").fill("17");
  await member.getByText("Submit", { exact: true }).click();
  await member.getByText("Your number is sealed.").waitFor();

  await h.getByText("Start draw now", { exact: true }).click();
  const spinning = '[data-phase="spinning"]';
  await Promise.all(
    [h, member].map((page) => page.locator(spinning).waitFor()),
  );
  const start = await h.locator(spinning).getAttribute("data-start");
  assert.equal(
    start,
    await member.locator(spinning).getAttribute("data-start"),
  );
  await member.waitForTimeout(1600);
  await member.reload();
  await member.locator(spinning).waitFor();
  assert.equal(
    start,
    await member.locator(spinning).getAttribute("data-start"),
  );
  for (const page of [h, member]) {
    await page.locator('[data-phase="revealed"]').waitFor({ timeout: 45000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  const final = await stateOf();
  for (const page of [h, member]) {
    assert.equal(
      await page.locator(".wheelHub b").textContent(),
      "#" + final.result.receipt.slot,
    );
    assert.equal(
      Number(await page.locator(".wheel").getAttribute("data-slot")),
      final.result.receipt.slot,
    );
    assert(
      (await page.locator(".drawWinner").innerText()).includes(
        final.pool.find((m) => m.id === final.result.winner).name,
      ),
    );
  }
  await member.screenshot({
    path: ".checks/wheel-result.png",
    animations: "disabled",
  });
  console.log(
    "Confirmed host bid, scheduled start, shared wheel and mid-spin reload passed",
  );
  await member
    .getByText("Verify draw", { exact: true })
    .click({ timeout: 45000 });
  await member.locator("[role=status]").waitFor({ timeout: 11000 });
  assert.match(await member.locator("[role=status]").innerText(), /^Verified/);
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
