import { test } from "node:test";
import assert from "node:assert/strict";
import { wheelAngle, slotAt, revealTime } from "../../src/auction/wheel.js";

test("Every supported roster and receipt slot stops under the pointer", () => {
  for (let count = 1; count <= 200; count++) {
    for (let slot = 1; slot <= count; slot++) {
      for (const time of [129.9999, 130, 480]) {
        const angle = wheelAngle(time, 100, 130, slot, count);
        assert.equal(slotAt(angle, count), slot);
      }
    }
  }
});

test("Mid-spin reconnect uses the same timeline and adding the result leaves the coasting angle unchanged", () => {
  const start = 100,
    stop = 111;
  assert.equal(wheelAngle(99, start, Infinity, undefined, 7), 0);
  for (const now of [100, 100.1, 101, 105, 106.9]) {
    assert.equal(
      wheelAngle(now, start, Infinity, undefined, 7),
      wheelAngle(now, start, stop, 5, 7),
    );
  }
  for (const slot of [1, 3, 6, 7]) {
    let prev = 0;
    for (let ms = 0; ms <= 12000; ms += 10) {
      const angle = wheelAngle(start + ms / 1000, start, stop, slot, 7);
      assert((angle - prev + 360) % 360 < 4.321);
      prev = angle;
    }
  }
});

test("The shared reveal timestamp takes precedence and older records still open", () => {
  assert.equal(revealTime({ draw: {} }), Infinity);
  assert.equal(revealTime({ result: { finished: 100 } }), 105);
  assert.equal(
    revealTime({ result: { finished: 100 }, draw: { reveal_at: 106 } }),
    106,
  );
});
