import { cues, playScore } from "./score.js";

const key = "bolify.sounds.v1";
const defaults = {
  enabled: true,
  volume: 55,
  buttons: true,
  live: true,
  timer: true,
};

function preferences(value) {
  const saved = { ...defaults };
  try {
    const input = JSON.parse(value);
    for (const name of Object.keys(defaults)) {
      if (typeof input?.[name] === typeof defaults[name])
        saved[name] = input[name];
    }
    saved.volume = Math.round(Math.min(100, Math.max(0, saved.volume)));
  } catch {
    /* A malformed preference should never block login. */
  }
  return saved;
}
function load() {
  try {
    return preferences(localStorage.getItem(key));
  } catch {
    return defaults;
  }
}
let settings = load();
const subscribers = new Set();
export const readSounds = () => settings;
export function subscribeSounds(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

let context;
let output;
let lastPlayed = -Infinity;
let lastAlert = -Infinity;
let generation = 0;
const AudioEngine = window.AudioContext || window.webkitAudioContext;
export const available = Boolean(AudioEngine);

function silence() {
  // Disconnect even notes scheduled for later so they cannot resume on unmute.
  generation++;
  output?.disconnect();
  output = null;
}
function update(value) {
  if (
    !value.enabled ||
    value.volume === 0 ||
    ["buttons", "live", "timer"].some((name) => settings[name] && !value[name])
  )
    silence();
  settings = value;
  if (output)
    output.gain.setTargetAtTime(
      settings.volume / 100,
      context.currentTime,
      0.012,
    );
  for (const notify of subscribers) notify();
}
export function setSounds(changes) {
  update({ ...settings, ...changes });
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    /* Session only. */
  }
  unlock();
}

// Creation and resume are restricted to a direct interaction, including on mobile.
function unlock() {
  if (!available || !settings.enabled || !settings.volume || document.hidden)
    return;
  try {
    if (!context || context.state === "closed") {
      context = new AudioEngine({ latencyHint: "interactive" });
      output = null;
    }
    if (context.state !== "running") context.resume().catch(() => {});
  } catch {
    /* The visual interface works without an audio device. */
  }
}

export function sound(name, group = "buttons") {
  if (
    !cues[name] ||
    !context ||
    !settings.enabled ||
    !settings.volume ||
    document.hidden ||
    (group !== "preview" && !settings[group])
  )
    return;
  const time = performance.now();
  if (group !== "preview") {
    if (name === "tap" && time - lastPlayed < 70) return;
    if (group === "timer" && time - lastAlert < 320) return;
    if ((name === "arrive" || name === "leave") && time - lastPlayed < 500)
      return;
    if (
      (group === "live" && name !== "arrive" && name !== "leave") ||
      name === "error"
    )
      lastAlert = time;
  }
  lastPlayed = time;
  const ticket = generation;
  function play() {
    if (
      ticket !== generation ||
      document.hidden ||
      context.state !== "running" ||
      performance.now() - time > 300
    )
      return;
    try {
      if (!output) {
        output = context.createGain();
        output.gain.value = settings.volume / 100;
        output.connect(context.destination);
      }
      playScore(context, output, cues[name]);
    } catch {
      /* Sound effects must never interrupt a bid. */
    }
  }
  if (context.state === "running") play();
  else if (navigator.userActivation?.isActive)
    context
      .resume()
      .then(play)
      .catch(() => {});
}

export function installSounds() {
  const events = new AbortController();
  const listen = (target, type, handler) =>
    target.addEventListener(type, handler, {
      capture: true,
      signal: events.signal,
    });
  for (const type of ["pointerdown", "pointerup", "keydown", "click"])
    listen(document, type, unlock);
  listen(document, "click", (e) => {
    const target = e.target.closest?.("button,a[href]");
    if (!target || target.disabled || target.closest("[data-audio-settings]"))
      return;
    sound(target.dataset.cue || "tap");
  });
  listen(document, "change", (e) => {
    if (
      e.target.matches?.("select,input[type=checkbox],input[type=radio]") &&
      !e.target.closest("[data-audio-settings]")
    )
      sound("select");
  });
  let lastInvalid = -Infinity;
  listen(document, "invalid", () => {
    const now = performance.now();
    if (now - lastInvalid > 300) sound("error");
    lastInvalid = now;
  });
  listen(document, "visibilitychange", () => {
    if (document.hidden) silence();
  });
  listen(window, "pagehide", silence);
  listen(window, "storage", (e) => {
    if (e.key === key || e.key === null) update(preferences(e.newValue));
  });
  return () => {
    events.abort();
    silence();
  };
}
