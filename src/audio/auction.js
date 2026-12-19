import { revealTime } from "../auction/wheel.js";

// Choose a single cue when one transaction changes several things. Only compare
// consecutive live snapshots, never replay a room's existing bids or activity.
export function auctionFrame(room, now) {
  const { status, result, draw } = room;
  if (room.expired || status === "EXPIRED" || now >= room.expiry)
    return { room, phase: "expired" };
  if (result) {
    const remaining = revealTime(room) - now;
    if (draw && remaining > 0)
      return { room, phase: "spin", step: Math.ceil(remaining * 2) };
    return { room, phase: "result" };
  }
  if (status === "LUCKY_DRAW" && draw && now >= draw.cutoff)
    return { room, phase: "spin", step: Math.ceil((draw.cutoff - now) * 2) };
  if (status === "LUCKY_DRAW" && draw)
    return {
      room,
      phase: "draw",
      step: Math.max(0, Math.ceil(draw.cutoff - now)),
    };
  return {
    room,
    phase: "active",
    step: Math.max(0, Math.ceil(room.end - now)),
  };
}

export function auctionCue(before, after) {
  if (!before || !after) return;
  const prev = before.room,
    room = after.room;
  if (room.token !== prev.token || room.session !== prev.session) return;
  if (after.phase === "expired")
    return before.phase === "expired" ? undefined : "closed";
  if (after.phase === "result") {
    if (
      before.phase !== "result" ||
      room.result.finished !== prev.result?.finished
    )
      return room.result.winner === room.me ? "winner" : "result";
    return;
  }
  if (after.phase === "spin") {
    if (before.phase !== "spin" || before.step > after.step) return "spin";
    return;
  }
  if (room.cycle !== prev.cycle && after.phase === "active") return "open";
  if (after.phase === "draw" && before.phase !== "draw") return "draw";
  if (room !== prev) {
    const event = room.events[0];
    if (
      event &&
      room.events.length > prev.events.length &&
      event.kind === "reverse"
    )
      return "reverse";
    const bid = room.bids[0];
    if (bid && !bid.reversed_at && bid.id !== prev.bids[0]?.id) {
      if (bid.member === room.me) return "accepted";
      if (prev.bids.find((b) => !b.reversed_at)?.member === prev.me)
        return "outbid";
      return "bid";
    }
    if (event && room.events.length > prev.events.length) {
      const name = {
        checkout: "pause",
        resume: "resume",
        settings: "select",
        extend: "extend",
        invite: "saved",
      }[event.kind];
      if (name) return name;
    }
    if (
      room.waiting.some((w) => !prev.waiting.some((old) => old.key === w.key))
    )
      return "request";
  }
  // Only sound a threshold as it passes. Avoid a train of late ticks after
  // suspension, an extension, or a large client clock correction.
  if (after.phase === before.phase && before.step - after.step === 1) {
    if (after.step === 1) return "last";
    if (after.step === 10 || (after.step >= 2 && after.step <= 5))
      return "tick";
  }
}

export function cueGroup(cue) {
  return ["tick", "last", "spin"].includes(cue) ? "timer" : "live";
}
