import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { base, click, executablePath } from "./support.mjs";

const browser = await chromium.launch({ executablePath });
const h = await browser.newPage({ viewport: { width: 1280, height: 960 } });
const makeMobile = (width) =>
  browser.newPage({
    viewport: { width, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
const a = await makeMobile(390),
  b = await makeMobile(360);
const errors = [];
for (const page of [h, a, b]) {
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(8500);
}
const shot = async (page, name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: ".checks/" + name + ".png" });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
};
const modal = (page) => page.getByRole("dialog");
const ok = async (res) => {
  assert(res.ok(), String(res.status()));
  return res.json();
};
try {
  await ok(
    await h.request.post(base + "/api/host", {
      data: { password: "temporary-test-host" },
    }),
  );
  const people = [];
  for (const [i, name] of ["Kavya Singh", "Dev Shah"].entries()) {
    const phone = "777770000" + i;
    const m = await ok(
      await h.request.post(base + "/api/members", { data: { phone, name } }),
    );
    people.push({ ...m, phone });
  }
  async function create() {
    const room = await ok(
      await h.request.post(base + "/api/rooms", {
        data: {
          pool: people.map((m) => m.id),
          seconds: 600,
          keep: 30,
          name: "Winter group",
          step: 500,
          value: 100000,
          minimum: 5000,
          buffer: 15,
          hidden: true,
        },
      }),
    );
    const path = base + "/api/rooms/" + room.token;
    await h.goto(base + "/#room/" + room.token);
    await h.locator(".roster").waitFor();
    return {
      path,
      url: base + "/b/" + room.token,
      state: async () => ok(await h.request.get(path + "?host=true")),
    };
  }
  const { path, url, state } = await create();
  for (const [i, page] of [a, b].entries()) {
    const { phone, pin } = people[i];
    await ok(await page.request.post(path + "/join", { data: { phone, pin } }));
    await page.goto(url);
    await page.locator(".bidbox").waitFor();
  }
  await a.locator(".bidbox .primary").click();
  await modal(a).waitFor();
  await shot(a, "review-bid");
  assert.equal((await state()).bids.length, 0);
  await click(a, "Cancel");
  await a.getByLabel("Custom total bid").fill("6500");
  await click(a, "Bid");
  await modal(a).waitFor();
  assert.equal((await state()).bids.length, 0);
  await b.locator(".bidbox .soft").click();
  await click(b, "Confirm ₹6,000");
  await click(a, "Review latest bid");
  await a.locator(".bidbox .primary").click();
  await click(a, "Confirm ₹6,500");
  await h.getByText("₹6,500", { exact: true }).first().waitFor();
  await click(a, "Stop bidding");
  await shot(a, "review-checkout");
  await click(a, "Cancel");
  assert.equal((await state()).remaining, 2);
  await click(a, "Stop bidding");
  await click(a, "Confirm stop");
  await a.locator(".watching").waitFor();
  await a.reload();
  await a.locator(".watching").waitFor();
  assert.equal(await a.locator(".bidbox").count(), 0);
  await shot(a, "watching");
  assert.equal((await state()).remaining, 1);
  await b.getByText("₹6,500", { exact: true }).first().waitFor();
  await b.getByLabel("Custom total bid").fill("7000");
  await click(b, "Bid");
  await click(b, "Confirm ₹7,000");
  await h.getByText("₹7,000", { exact: true }).first().waitFor();
  await shot(h, "checkout-roster");
  await click(h, "Stop bidding for Dev Shah");
  await modal(h).getByText("Dev Shah").waitFor();
  await shot(h, "host-checkout");
  await click(h, "Cancel");
  assert.equal((await state()).status, "ACTIVE");
  await click(h, "Stop bidding for Dev Shah");
  await click(h, "Confirm stop");
  await Promise.all(
    [h, a, b].map((page) => page.getByText("Final settlement").waitFor()),
  );
  const settled = await state();
  assert.equal(settled.remaining, 0);
  assert.equal(settled.result.payout, 93000);
  assert.equal(settled.result.winner, people[1].id);
  await shot(b, "checkout-final");
  console.log(
    "Confirmed bids, cancellation, stale review, watch-only reload, and final host checkout passed",
  );
  const next = await create();
  await Promise.all([a.goto(next.url), b.goto(next.url)]);
  await click(a, "हिन्दी");
  await click(a, "बोली रोकें");
  await click(a, "बोली रोकने की पुष्टि करें");
  await a.locator(".watching").waitFor();
  await click(b, "Stop bidding");
  await modal(b)
    .getByText(/lucky draw will start immediately/)
    .waitFor();
  await click(b, "Confirm stop");
  await Promise.all([a, b].map((p) => p.locator(".pool").waitFor()));
  const draw = await next.state();
  assert.equal(draw.status, "LUCKY_DRAW");
  assert.deepEqual(
    draw.pool.map((m) => m.id),
    people.map((m) => m.id),
  );
  assert(draw.pool.every((m) => m.checked_out));
  await a.locator("input[name=number]").fill("91");
  await click(a, "भेजें");
  await a.getByText("आपका अंक सुरक्षित है।").waitFor();
  await shot(a, "checkout-draw");
  assert.deepEqual(errors, []);
  console.log(
    "Hindi checkout and immediate zero-bid draw with both invitees passed",
  );
} catch (e) {
  for (const page of [h, a, b])
    console.log(await page.locator("body").innerText());
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
