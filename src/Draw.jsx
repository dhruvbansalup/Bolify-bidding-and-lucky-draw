import { sound } from "./audio/engine";
import React, { useState, useRef } from "react";
import {
  Play,
  Trophy,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Check,
  CircleAlert,
} from "lucide-react";
import { CopyButton, ErrorText, useTask, money } from "./shared";
import { api, pathFor } from "./api";
import { useText } from "./i18n";

import Wheel from "./auction/Wheel.jsx";
import { revealTime } from "./auction/wheel";

async function sha(text) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(raw), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export function Pool({ room }) {
  const { pool, result } = room;
  return (
    <div className="pool">
      {pool.map((m, i) => (
        <div className="between" key={m.id}>
          <span>
            #{i + 1}　{m.name}
          </span>
          <b>{result?.receipt?.inputs[m.id] ?? "—"}</b>
        </div>
      ))}
    </div>
  );
}
export function Draw({ room, now, host, clock, refresh, enabled }) {
  const t = useText();
  const { busy, error, run } = useTask(),
    [sent, set] = useState(false);
  const startKey = useRef(null);
  const { draw, token, pool, result } = room;
  const remaining = Math.max(0, Math.ceil(draw.cutoff - now));
  const waiting = !result && remaining > 0;
  const stop = revealTime(room);
  const revealed = !!result && now >= stop;
  const slot = result?.receipt?.slot;
  const mine = pool.findIndex((m) => m.id === room.me) + 1;
  function start() {
    run(async () => {
      startKey.current ??= crypto.randomUUID();
      await api(pathFor(token) + "/control", {
        kind: "start_draw",
        cycle: room.cycle,
        key: startKey.current,
      });
      refresh();
    });
  }
  function submit(e) {
    e.preventDefault();
    const number = Number(e.target.elements.number.value);
    run(async () => {
      await api(pathFor(token) + "/number", { number, cycle: room.cycle });
      sound("saved");
      set(true);
    });
  }

  return (
    <section className="panel drawPanel">
      <div className="drawStage">
        <div className="between">
          <h2 className="row">
            <Sparkles />
            {t("Lucky draw", "लकी ड्रॉ")}
          </h2>
          <span>
            {pool.length} {t("members", "सदस्य")}
          </span>
        </div>
        <Wheel
          count={pool.length}
          start={draw.spin_at ?? draw.cutoff}
          stop={stop}
          slot={slot}
          clock={clock}
          waiting={waiting}
          revealed={revealed}
          remaining={remaining}
        />
        <div className="drawCaption" aria-live="polite">
          {revealed ? (
            <strong className="drawWinner">
              <Trophy />
              {pool[slot - 1].name}
              {mine === slot ? t(" (you)", " (आप)") : ""}
            </strong>
          ) : waiting ? (
            mine ? (
              t("Your slot", "आपका क्रमांक") + " #" + mine
            ) : (
              t(
                "All invited members are in the draw",
                "सभी आमंत्रित सदस्य ड्रॉ में हैं",
              )
            )
          ) : (
            t("Choosing the winning slot…", "विजेता का क्रमांक चुना जा रहा है…")
          )}
        </div>
        <div className="drawPayout">
          {t("Winner receives", "विजेता को मिलेंगे")}{" "}
          <b>{money(room.value - room.minimum)}</b>
        </div>
      </div>
      {waiting && (
        <div className="inside stack">
          {host ? (
            <>
              <button
                className="primary"
                disabled={busy || !enabled}
                onClick={start}
              >
                <Play />
                {t("Start draw now", "ड्रॉ अभी शुरू करें")}
              </button>
              <p>
                {t(
                  "Starting now closes number entry for everyone. Otherwise the wheel spins when the timer reaches zero.",
                  "अभी शुरू करने पर कोई और अंक नहीं भेज सकेगा। समय पूरा होने पर पहिया अपने आप घूमेगा।",
                )}
              </p>
            </>
          ) : (
            <p>
              {t(
                "You're in the draw even without a number. The host can start early.",
                "बिना अंक भेजे भी आप ड्रॉ में शामिल हैं। संचालक ड्रॉ जल्दी शुरू कर सकते हैं।",
              )}
            </p>
          )}
          {!host &&
            (draw.submitted || sent ? (
              <p className="row">
                <Check />
                {t("Your number is sealed.", "आपका अंक सुरक्षित है।")}
              </p>
            ) : (
              <form onSubmit={submit} className="row">
                <input
                  name="number"
                  aria-label={t("Optional number", "वैकल्पिक अंक")}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="99"
                  required
                  placeholder={t("Optional · 1 to 99", "वैकल्पिक · 1 से 99")}
                />
                <button className="primary" disabled={busy || !enabled}>
                  {t("Submit", "भेजें")}
                </button>
              </form>
            ))}

          <ErrorText text={error} />
          <h3>{t("Fixed draw order", "ड्रॉ का तय क्रम")}</h3>
          <Pool room={room} />
          <details className="drawProof">
            <summary>{t("Draw details", "ड्रॉ का विवरण")}</summary>
            <div className="calc">
              <b>
                {t("Scheduled drand round", "निर्धारित drand राउंड")} #
                {draw.round}
              </b>
              <small>
                {t(
                  "An early start selects an earlier round when available. The backup seed commitment stays the same.",
                  "जल्दी शुरू करने पर उपलब्ध होने पर पहले का राउंड चुना जाएगा। वैकल्पिक सीड का हैश वही रहेगा।",
                )}
              </small>
              <code>{draw.commitment}</code>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
export function Receipt({ room }) {
  const t = useText();
  const { result, draw, pool } = room,
    r = result.receipt;
  const [message, set] = useState(""),
    [busy, wait] = useState(false);
  const fromBeacon = r.source === "drand";
  const link = "https://api.drand.sh" + draw.path;
  const description = fromBeacon
    ? t("Public drand round #", "सार्वजनिक drand राउंड #") + draw.round
    : t("Pre-committed backup seed", "पहले से तय वैकल्पिक सीड");
  const math = t(
    "(" +
      r.external +
      " + " +
      r.crowd +
      ") ÷ " +
      pool.length +
      " leaves a remainder of " +
      (r.slot - 1) +
      ". Add 1 for slot #" +
      r.slot +
      ".",
    "(" +
      r.external +
      " + " +
      r.crowd +
      ") ÷ " +
      pool.length +
      " का शेष " +
      (r.slot - 1) +
      " है। इसमें 1 जोड़ने पर क्रमांक #" +
      r.slot +
      " मिलता है।",
  );
  const lines = [
    "Bolify · " + room.name,
    description,
    fromBeacon ? link : t("Commitment: ", "हैश · ") + draw.commitment,
    t("Source: ", "स्रोत · ") + r.random,
    ...pool.map(
      (m, i) =>
        "#" +
        (i + 1) +
        " " +
        m.name +
        " · " +
        (r.inputs[m.id] ?? t("no entry", "कोई अंक नहीं")),
    ),
    math,
    t("Winner: ", "विजेता · ") + pool[r.slot - 1].name,
    t("Payout: ", "भुगतान · ") + money(result.payout),
  ];
  async function verify() {
    wait(true);
    set("");
    try {
      let source;
      if (fromBeacon) {
        const data = await fetch(link, {
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(8000),
        }).then((r) => r.json());
        if (data.round === draw.round) source = data.randomness;
      } else if ((await sha(r.random)) === draw.commitment) source = r.random;
      const sum = Object.values(r.inputs).reduce((a, b) => a + b, 0);
      const external = parseInt(source?.slice(-6), 16);
      const index = (external + sum) % pool.length;
      const valid =
        source === r.random &&
        external === r.external &&
        sum === r.crowd &&
        index + 1 === r.slot &&
        pool[index].id === result.winner;
      sound(valid ? "saved" : "error");
      set(
        valid
          ? t(
              "Verified. The source and winning slot match.",
              "सत्यापित। स्रोत और विजयी क्रमांक सही हैं।",
            )
          : t(
              "Mismatch. Check the source and the draw order.",
              "मिलान नहीं हुआ। स्रोत और ड्रॉ का क्रम जाँचें।",
            ),
      );
    } catch {
      sound("error");
      set(
        t(
          "Unable to check the source. Try again on a secure connection.",
          "स्रोत की जाँच नहीं हो पाई। सुरक्षित कनेक्शन से फिर कोशिश करें।",
        ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel inside stack">
      <h2 className="row">
        <ShieldCheck />
        {t("Fairness receipt", "ड्रॉ का प्रमाण")}
      </h2>
      {fromBeacon ? (
        <a href={link} target="_blank" rel="noreferrer" className="row">
          {description}
          <ExternalLink />
        </a>
      ) : (
        <>
          <b>{description}</b>
          <p>
            {t(
              "The public round was unavailable. The backup was sealed before number entry.",
              "सार्वजनिक राउंड उपलब्ध नहीं था। वैकल्पिक सीड अंक जमा होने से पहले तय था।",
            )}
          </p>
          <small>
            {t("Published SHA-256 commitment", "पहले प्रकाशित SHA-256 हैश")}
          </small>
          <code>{draw.commitment}</code>
        </>
      )}
      <code>{r.random}</code>
      <p>
        {t("Last six hex digits", "अंतिम छह हेक्स अंक")} ({r.random.slice(-6)}) ={" "}
        {r.external}. {t("Group sum", "समूह का जोड़")} = {r.crowd}.
      </p>
      <div className="calc">{math}</div>
      <div className="between">
        <b>{t("Draw order", "ड्रॉ का क्रम")}</b>
        <small>{t("Number", "अंक")}</small>
      </div>
      <Pool room={room} />
      <button className="primary" disabled={busy} onClick={verify}>
        <ShieldCheck />
        {busy ? t("Checking…", "जाँच हो रही है…") : t("Verify draw", "ड्रॉ जाँचें")}
      </button>
      {message && <p role="status">{message}</p>}
      <CopyButton value={lines.join("\n")}>
        {t("Copy receipt for WhatsApp", "WhatsApp के लिए प्रमाण कॉपी करें")}
      </CopyButton>
    </section>
  );
}
