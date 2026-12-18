import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const base = "http://127.0.0.1:8092";
const host = await browser.newPage({ viewport: { width: 1420, height: 900 } });
const member = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const errors = [];
for (const page of [host, member]) {
  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
}
const shot = async (page, name) => {
  await page.waitForTimeout(450);
  await page.screenshot({ path: ".checks/" + name + ".png" });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
};
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
try {
  await host.goto(base);
  await host.locator("input[name=password]").waitFor();
  await shot(host, "desktop");
  if (await host.locator("input[name=name]").count())
    await host.locator("input[name=name]").fill("Dhruv Shah");
  await host.locator("input[name=password]").fill("temporary-test-host");
  await host.locator("form button.primary").click();
  await click(host, "Members");
  await click(host, "Add member");
  const phone = "9" + String(Date.now()).slice(-9);
  await host.locator("[name=name]").fill("Anaya Patel");
  await host.locator("[name=phone]").fill(phone);
  await host.locator("dialog form button").click();
  const pin = await host.locator(".pin").innerText();
  await click(host, "Done");
  await click(host, "Auctions");
  await shot(host, "home");
  await click(host, "New auction");
  await host.locator("[name=name]").fill("December Auction");
  await host.locator("[name=seconds]").selectOption("15");
  await click(host, "Start auction");
  await host.locator(".score").waitFor();
  const url = base + "/b/" + host.url().split("/").pop();
  await member.goto(url);
  await member.locator("[name=phone]").fill(phone);
  await member.locator("input[type=password]").fill(pin);
  await shot(member, "mobile-login");
  await click(member, "Join auction");
  await member.locator(".bidbox").waitFor();
  await member.getByLabel("Custom total bid").fill("7000");
  await click(member, "Bid");
  await click(member, "Confirm ₹7,000");
  await host.getByText("₹93,000", { exact: true }).waitFor();
  await shot(host, "live");
  await shot(member, "bid");
  console.log(
    "Host setup, directory, invite, mobile PIN, custom confirmation and live payout passed",
  );
  await member.getByText("Final settlement").waitFor({ timeout: 20000 });
  assert(await member.getByText("₹93,000", { exact: true }).isVisible());
  console.log("Automatic settlement passed");
  await click(host, "Expire link now");
  await host.locator("dialog button.red").click();
  await member.getByText("Link unavailable").waitFor();
  assert.equal((await member.request.get(url)).status(), 410);
  assert.deepEqual(errors, []);
  console.log("Expiry passed");
} catch (e) {
  console.log(
    "Host body",
    await host.locator("body").innerText(),
    "Member body",
    await member.locator("body").innerText(),
  );
  throw e;
} finally {
  await browser.close();
}
