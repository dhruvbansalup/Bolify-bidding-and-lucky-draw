// Short tuned percussion. Each note is [pitch, onset, decay, level, voice].
// The bell and wood voices add a second resonant partial to a soft fundamental.
const gavel = [
  [198, 0, 0.14, 0.34, "wood"],
  [518, 0, 0.055, 0.16, "wood"],
  [294, 0.095, 0.09, 0.12, "wood"],
];
const rise = [
  [523, 0, 0.18, 0.17],
  [784, 0.075, 0.28, 0.18, "bell"],
];
const fanfare = [
  [523, 0, 0.26, 0.18, "bell"],
  [659, 0.1, 0.28, 0.18],
  [784, 0.2, 0.32, 0.18, "bell"],
  [1047, 0.34, 0.65, 0.19, "bell"],
  [523, 0.34, 0.75, 0.15],
  [1319, 0.49, 0.48, 0.08],
];

export const cues = {
  tap: [[410, 0, 0.058, 0.1, "wood"]],
  select: [[659, 0, 0.08, 0.12]],
  review: [
    [440, 0, 0.1, 0.13],
    [554, 0.045, 0.15, 0.12],
  ],
  copy: [
    [880, 0, 0.075, 0.13],
    [1175, 0.05, 0.105, 0.12],
  ],
  saved: rise,
  arrive: [
    [392, 0, 0.11, 0.11, "wood"],
    [587, 0.065, 0.16, 0.105],
  ],
  leave: [
    [494, 0, 0.1, 0.09],
    [330, 0.062, 0.12, 0.09, "wood"],
  ],
  remove: [
    [523, 0, 0.12, 0.15],
    [349, 0.08, 0.18, 0.14],
  ],
  error: [
    [330, 0, 0.135, 0.17, "reed"],
    [247, 0.112, 0.22, 0.15, "reed"],
  ],
  open: [...gavel, [523, 0.17, 0.22, 0.17], [784, 0.26, 0.36, 0.15, "bell"]],
  bid: [
    [659, 0, 0.21, 0.17, "bell"],
    [784, 0.074, 0.22, 0.125],
  ],
  accepted: [
    [523, 0, 0.14, 0.19, "wood"],
    [784, 0.065, 0.2, 0.18],
    [1047, 0.155, 0.4, 0.16, "bell"],
  ],
  outbid: [
    [880, 0, 0.15, 0.16, "bell"],
    [587, 0.105, 0.3, 0.17, "bell"],
  ],
  request: [
    [587, 0, 0.26, 0.15, "bell"],
    [587, 0.16, 0.3, 0.15, "bell"],
  ],
  pause: [
    [523, 0, 0.13, 0.13],
    [392, 0.095, 0.18, 0.13],
  ],
  resume: [
    [392, 0, 0.13, 0.14],
    [523, 0.095, 0.19, 0.15, "bell"],
  ],
  reverse: [
    [659, 0, 0.14, 0.14],
    [523, 0.08, 0.13, 0.15],
    [392, 0.16, 0.2, 0.15],
  ],
  extend: [
    [440, 0, 0.11, 0.12],
    [554, 0.07, 0.11, 0.13],
    [659, 0.14, 0.24, 0.15, "bell"],
  ],
  tick: [[740, 0, 0.09, 0.14, "wood"]],
  last: [[988, 0, 0.15, 0.17, "wood"]],
  draw: [
    ...gavel,
    [440, 0.16, 0.23, 0.13],
    [659, 0.26, 0.24, 0.13],
    [880, 0.36, 0.28, 0.13, "bell"],
  ],
  spin: [
    [392, 0, 0.1, 0.12, "wood"],
    [494, 0.08, 0.13, 0.12, "wood"],
    [587, 0.16, 0.17, 0.12, "wood"],
  ],
  closed: gavel,
  result: [
    ...gavel,
    [392, 0.18, 0.48, 0.18],
    [523, 0.18, 0.44, 0.14],
    [784, 0.27, 0.55, 0.12, "bell"],
  ],
  winner: fanfare,
};

export function playScore(context, output, notes) {
  const start = context.currentTime + 0.006;
  for (const [pitch, delay, decay, level, voice] of notes) {
    const at = start + delay;
    function tone(hz, length, strength, type = "sine") {
      const source = context.createOscillator();
      const gain = context.createGain();
      source.type = type;
      if (voice === "wood") {
        source.frequency.setValueAtTime(hz * 1.6, at);
        source.frequency.exponentialRampToValueAtTime(hz, at + 0.016);
      } else source.frequency.setValueAtTime(hz, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(
        strength,
        at + (voice === "wood" ? 0.002 : 0.006),
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      gain.gain.linearRampToValueAtTime(0, at + length + 0.005);
      source.connect(gain).connect(output);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start(at);
      source.stop(at + length + 0.01);
    }
    tone(pitch, decay, level, voice === "reed" ? "triangle" : "sine");
    if (voice === "wood") tone(pitch * 2.64, decay * 0.56, level * 0.34);
    if (voice === "bell") tone(pitch * 2.012, decay * 0.64, level * 0.22);
  }
}
