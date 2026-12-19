// Degrees clockwise. Slot 1 is centred under the fixed pointer at twelve o'clock.
const speed = 432;
const ramp = 0.9;
const wrap = (angle) => ((angle % 360) + 360) % 360;
const coast = (seconds) =>
  seconds <= ramp
    ? (speed * seconds * seconds) / (2 * ramp)
    : speed * (seconds - ramp / 2);

export function wheelAngle(now, start, stop, slot, count) {
  if (now <= start) return 0;
  const target = (-(slot - 1) * 360) / count;
  if (slot && now >= stop) return wrap(target);
  const brake = stop - 4.1;
  if (!slot || now <= brake) return wrap(coast(now - start));
  const from = coast(brake - start);
  const duration = stop - brake;
  const travel = speed * duration;
  // Pick the turn nearest uniform deceleration. The cubic matches the
  // incoming speed at the brake point and reaches zero at the winning slot.
  const distance =
    target - from + 360 * Math.round((travel / 2 + from - target) / 360);
  const t = (now - brake) / duration;
  return wrap(
    from + travel * t * (1 - t) ** 2 + distance * t * t * (3 - 2 * t),
  );
}

export function slotAt(angle, count) {
  return (Math.round((wrap(-angle) * count) / 360) % count) + 1;
}

export function revealTime(room) {
  return (
    room.draw?.reveal_at ?? (room.result ? room.result.finished + 5 : Infinity)
  );
}
