import { sound } from "./audio/engine";
import React, { useState } from "react";
import {
  Shuffle,
  ShieldCheck,
  ExternalLink,
  Check,
  CircleAlert,
} from "lucide-react";
import { CopyButton, ErrorText, useTask, money } from "./shared";
import { api, pathFor } from "./api";
import { useText } from "./i18n";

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
export function Draw({ room, now, host }) {
  const t = useText();
  const { busy, error, run } = useTask(),
    [sent, set] = useState(false);
  const { draw, token, pool, result } = room;
  const left = Math.max(0, Math.ceil(draw.cutoff - now));
  const spinning = result && now < result.finished + 5;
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
    <section className="panel inside stack">
      <h2 className="row">
        <Shuffle />
        {t("Lucky draw", "लकी ड्रॉ")}
      </h2>
      {spinning ? (
        <div className="spin" aria-live="off">
          <small>
            {t("Drawing the winning slot", "विजेता का क्रमांक चुना जा रहा है")}
          </small>
          #{1 + (Math.floor(now * 8) % pool.length)}
        </div>
      ) : (
        <>
          <p>
            {t(
              "No valid bids. All " +
                pool.length +
                " invited members are eligible. The payout is ",
              "कोई मान्य बोली नहीं। सभी " +
                pool.length +
                " आमंत्रित सदस्य पात्र हैं। भुगतान है ",
            )}
            {money(room.value - room.minimum)}.
          </p>
          {left > 0 ? (
            <>
              <b>
                {t(
                  "Number entry closes in " + left + "s",
                  "अंक भेजने के लिए " + left + " सेकंड बाकी हैं",
                )}
              </b>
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
                    <button className="primary" disabled={busy}>
                      {t("Submit", "भेजें")}
                    </button>
                  </form>
                ))}
            </>
          ) : (
            <p>
              {t(
                "Numbers locked. Waiting for the public round…",
                "अंक दर्ज हो गए। सार्वजनिक राउंड की प्रतीक्षा है…",
              )}
            </p>
          )}
          <ErrorText text={error} />
        </>
      )}
      <div className="calc">
        <b>
          {t("drand round", "drand राउंड")} #{draw.round}
        </b>
        <small>
          {t("Backup seed commitment", "वैकल्पिक सीड का पहले से प्रकाशित हैश")}
        </small>
        <code>{draw.commitment}</code>
      </div>
      <h3>{t("Fixed draw order", "ड्रॉ का तय क्रम")}</h3>
      <Pool room={room} />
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
