import test from "node:test";
import assert from "node:assert/strict";
import { auctionFrame, auctionCue, cueGroup } from "../../src/audio/auction.js";
import { cues } from "../../src/audio/score.js";

const initial = {
  token: "room",
  session: "member",
  cycle: 0,
  status: "ACTIVE",
  expiry: 500,
  end: 100,
  me: 1,
  result: null,
  bids: [],
  waiting: [],
  events: [],
};
const sample = (changes = {}, now = 50) =>
  auctionFrame({ ...initial, ...changes }, now);
const before = sample();
const mine = { id: 11, member: 1 };
const other = { id: 12, member: 2 };
const bid = sample({ bids: [mine] });
const outbid = sample({ bids: [other, mine] });
const draw = { cutoff: 76 };
const result = { winner: 1, finished: 90 };

test("silent first snapshot, repeated snapshots, reconnects and account changes", () => {
  assert.equal(auctionCue(null, bid), undefined);
  assert.equal(auctionCue(bid, sample({ bids: [mine] })), undefined);
  assert.equal(
    auctionCue(bid, sample({ session: "other", bids: [other] })),
    undefined,
  );
  assert.equal(
    auctionCue(bid, sample({ token: "another", bids: [other] })),
    undefined,
  );
  assert.equal(auctionCue(bid, null), undefined);
  assert.equal(auctionCue(null, sample({ result })), undefined);
  assert.equal(
    auctionCue(before, sample({ pool: [{ online: true }] })),
    undefined,
  );
});

test("distinguish accepted bid, new bid, higher competing bid and reversal", () => {
  assert.equal(auctionCue(before, bid), "accepted");
  assert.equal(auctionCue(before, outbid), "bid");
  assert.equal(auctionCue(bid, outbid), "outbid");
  assert.equal(
    auctionCue(bid, sample({ bids: [{ id: 13, member: 1 }, mine] })),
    "accepted",
  );
  assert.equal(
    auctionCue(
      outbid,
      sample({
        events: [{ kind: "reverse" }],
        bids: [{ ...other, reversed_at: 51 }, mine],
      }),
    ),
    "reverse",
  );
  assert.equal(
    auctionCue(before, sample({ bids: [mine], end: 120 })),
    "accepted",
  );
});

test("live controls, invitation and approval requests sound once per change", () => {
  for (const [kind, cue] of Object.entries({
    invite: "saved",
    resume: "resume",
    checkout: "pause",
    extend: "extend",
    reverse: "reverse",
    settings: "select",
  })) {
    const frame = sample({ events: [{ kind }] });
    assert.equal(auctionCue(before, frame), cue);
    assert.equal(auctionCue(frame, sample({ events: [{ kind }] })), undefined);
  }
  const waiting = sample({ waiting: [{ key: "a" }] });
  assert.equal(auctionCue(before, waiting), "request");
  assert.equal(auctionCue(waiting, before), undefined);
  assert.equal(auctionCue(before, sample({ cycle: 1 })), "open");
  assert.equal(auctionCue(before, sample({ expired: true })), "closed");
});

test("countdown plays once at 10 and 5 through 1, with no ticks at zero or on clock jumps", () => {
  const received = [];
  let prior = sample({}, 88);
  for (let i = 1; i <= 13 * 8; i++) {
    const next = sample({}, 88 + i / 8);
    const name = auctionCue(prior, next);
    if (name) received.push([next.step, name]);
    prior = next;
  }
  assert.deepEqual(received, [
    [10, "tick"],
    [5, "tick"],
    [4, "tick"],
    [3, "tick"],
    [2, "tick"],
    [1, "last"],
  ]);
  assert.equal(auctionCue(before, sample({}, 99)), undefined);
  assert.equal(auctionCue(sample({}, 98), sample({ end: 110 }, 99)), undefined);
});

test("settlement takes priority over the final stop and only the winner receives the fanfare", () => {
  const ended = sample(
    { result, events: [{ kind: "all_out" }], status: "ENDED" },
    90,
  );
  assert.equal(auctionCue(bid, ended), "winner");
  assert.equal(auctionCue(ended, sample({ result }, 91)), undefined);
  for (const me of [2, null]) {
    assert.equal(auctionCue(before, sample({ result, me })), "result");
  }
});

test("draw countdown and animation finish before the winner cue", () => {
  const drawing = sample({ status: "LUCKY_DRAW", draw }, 70);
  assert.equal(auctionCue(before, drawing), "draw");
  assert.equal(
    auctionCue(drawing, sample({ status: "LUCKY_DRAW", draw }, 71)),
    "tick",
  );
  const spin = sample({ draw, result }, 90);
  assert.equal(auctionCue(drawing, spin), "spin");
  assert.equal(auctionCue(spin, sample({ draw, result }, 90.125)), undefined);
  assert.equal(auctionCue(spin, sample({ draw, result }, 90.5)), "spin");
  assert.equal(auctionCue(spin, sample({ draw, result }, 95)), "winner");
  assert.equal(cueGroup("spin"), "timer");
  assert.equal(cueGroup("winner"), "live");
});

test("all instruments have short finite envelopes within the intended level", () => {
  for (const notes of Object.values(cues)) {
    assert(notes.length > 0);
    for (const [hz, at, length, level] of notes) {
      assert(hz >= 100 && hz <= 2000);
      assert(at >= 0 && length > 0.02 && at + length < 1.5);
      assert(level > 0 && level < 0.4);
    }
  }
});
