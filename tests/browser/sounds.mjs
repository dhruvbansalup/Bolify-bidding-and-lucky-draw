// Measure the running Web Audio graph directly in the browser.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { base, click, executablePath } from "./support.mjs";

const browser = await chromium.launch({ executablePath });
const hostBrowser = await browser.newContext({
  viewport: { width: 1140, height: 840 },
});
const h = await hostBrowser.newPage();
const m = await browser.newPage({
  viewport: { width: 360, height: 800 },
  isMobile: true,
  hasTouch: true,
});
const errors = [];
const count = (page) => page.evaluate(() => window.probe.notes);
const reset = (page) =>
  page.evaluate(() => {
    window.probe.notes = 0;
    window.probe.peak = 0;
  });
const posted = async (page, path, data) => {
  const response = await page.request.post(base + path, { data });
  assert(response.ok(), String(response.status()));
  return response.json();
};
const expectOutput = (page) =>
  page.waitForFunction(() => window.probe.peak > 0.001);
const fit = async (page, name) => {
  await page.waitForTimeout(250);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.screenshot({ path: ".checks/" + name + ".png" });
};
try {
  for (const page of [h, m]) {
    page.setDefaultTimeout(7500);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const probe = (window.probe = {
        peak: 0,
        notes: 0,
        contexts: 0,
        outputs: 0,
      });
      const original = AudioNode.prototype.connect;
      const disconnect = AudioNode.prototype.disconnect;
      const start = OscillatorNode.prototype.start;
      const seen = new WeakSet();
      const outputs = new WeakMap();
      AudioNode.prototype.connect = function (target, ...args) {
        if (target === this.context.destination && this instanceof GainNode) {
          if (!seen.has(this.context)) {
            seen.add(this.context);
            probe.contexts++;
          }
          const meter = this.context.createAnalyser();
          meter.fftSize = 4096;
          original.call(this, meter);
          outputs.set(this, meter);
          probe.outputs++;
          const samples = new Float32Array(meter.fftSize);
          const inspect = () => {
            if (!outputs.has(this)) return;
            meter.getFloatTimeDomainData(samples);
            for (const s of samples)
              probe.peak = Math.max(probe.peak, Math.abs(s));
            requestAnimationFrame(inspect);
          };
          inspect();
        }
        return original.call(this, target, ...args);
      };
      AudioNode.prototype.disconnect = function (...args) {
        if (outputs.delete(this)) probe.outputs--;
        return disconnect.apply(this, args);
      };
      OscillatorNode.prototype.start = function (...args) {
        probe.notes++;
        return start.apply(this, args);
      };
    });
  }
  const { setup } = await (await h.request.get(base + "/api/home")).json();
  await posted(h, "/api/host", {
    name: "Audio test",
    password: "temporary-test-host",
    setup,
  });
  const phone = "7777333344";
  const player = await posted(h, "/api/members", { name: "Asha", phone });
  const room = await posted(h, "/api/rooms", {
    name: "Audio trial",
    pool: [player.id],
    seconds: 180,
    keep: 5,
    value: 100000,
    minimum: 5000,
    step: 500,
    hidden: true,
  });
  const path = "/api/rooms/" + room.token;
  await h.goto(base + "/#room/" + room.token);
  await h.locator(".roster").waitFor();
  assert.equal(await count(h), 0);
  await click(h, "Sound settings");
  await click(h, "Test sound");
  await expectOutput(h);
  const output = await h.evaluate(() => window.probe);
  assert(output.peak < 1 && output.contexts === 1);
  await fit(h, "audio-desktop");
  // Other tabs pick up changes immediately, even with a settings dialog open.
  const sibling = await h.context().newPage();
  await sibling.goto(base);
  await sibling.getByRole("button", { name: "Account", exact: true }).waitFor();
  await click(sibling, "Sound settings");
  await click(h, "Mute");
  await sibling.getByRole("button", { name: "Unmute", exact: true }).waitFor();
  await sibling.close();
  assert.equal(await h.evaluate(() => window.probe.outputs), 0);
  await click(h, "Done");
  await h.reload();
  await click(h, "Sound settings");
  assert(
    await h.getByRole("button", { name: "Unmute", exact: true }).isVisible(),
  );
  assert.equal(await count(h), 0);
  await click(h, "Unmute");
  await h.getByRole("slider").press("ArrowLeft");
  await h.getByRole("switch", { name: "Buttons and confirmations" }).click();
  await click(h, "Done");
  await h.reload();
  await click(h, "Sound settings");
  assert.equal(await h.getByRole("slider").inputValue(), "54");
  assert.equal(
    await h
      .getByRole("switch", { name: "Buttons and confirmations" })
      .isChecked(),
    false,
  );
  await click(h, "Done");
  await click(h, "Activity");
  assert.equal(await count(h), 0);

  await m.goto(base + "/b/" + room.token);
  await m.locator("input[name=phone]").fill(phone);
  await m.locator("input[type=password]").fill(player.pin);
  await click(m, "Join auction");
  await m.locator(".bidbox").waitFor();
  await expectOutput(m);
  await h.locator(".presence.online").waitFor();
  await expectOutput(h);
  await h.waitForTimeout(400);
  await reset(h);
  await click(m, "हिन्दी");
  await click(m, "आवाज़ की सेटिंग");
  await fit(m, "audio-mobile-hi");
  await m.setViewportSize({ width: 320, height: 640 });
  await fit(m, "audio-small-hi");
  await m.setViewportSize({ width: 360, height: 800 });
  await click(m, "हो गया");
  await click(m, "English");
  await m.locator(".bidbox .primary").click();
  await click(m, "Cancel");
  assert.equal(await count(h), 0);
  await m.locator(".bidbox .primary").click();
  await reset(m);
  await click(m, "Confirm ₹5,500");
  await h.locator(".score").getByText("₹5,500", { exact: true }).waitFor();
  await expectOutput(h);
  await m.waitForFunction(() => window.probe.notes >= 5);
  assert.equal(await m.evaluate(() => window.probe.contexts), 1);
  // Reconnect and refresh on pageshow, with the existing bid still visible.
  await h.waitForTimeout(550);
  await reset(h);
  await h.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await h.waitForTimeout(1200);
  assert.equal(await count(h), 0);
  await click(h, "Sound settings");
  await h.getByRole("switch", { name: "Live auction alerts" }).click();
  await click(h, "Done");
  await reset(m);
  await posted(h, path + "/control", {
    kind: "finish",
    key: crypto.randomUUID(),
  });
  await m.getByText("Final settlement").waitFor();
  await h.getByText("Final settlement").waitFor();
  await expectOutput(m);
  assert.equal(await count(h), 0);
  assert((await count(m)) >= 6);
  const silent = await browser.newPage();
  silent.on("pageerror", (error) => errors.push(error.message));
  await silent.addInitScript(() => {
    window.AudioContext = undefined;
    window.webkitAudioContext = undefined;
  });
  await silent.goto(base);
  await click(silent, "Sound settings");
  await silent.getByText(/can’t play sound effects/).waitFor({ timeout: 5000 });
  assert.deepEqual(errors, []);
  console.log(
    "Measured sound output, mute, saved volume, per-group settings, mobile login, live bids, reconnect, winner and silent fallback passed",
  );
} catch (error) {
  for (const page of [h, m])
    console.log(
      await page.evaluate(() => window.probe),
      (await page.locator("body").innerText()).slice(0, 550),
    );
  console.log(errors);
  throw error;
} finally {
  await browser.close();
}
