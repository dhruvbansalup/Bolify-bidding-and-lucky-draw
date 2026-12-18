import React, { useState, useRef } from "react";
import {
  Timer,
  Crown,
  Users,
  ArrowLeft,
  Link2,
  LockKeyhole,
  ArrowUpRight,
  EyeOff,
} from "lucide-react";
import { api, pathFor, invite } from "./api";
import { useText } from "./i18n";
import {
  money,
  timeLeft,
  Notice,
  CopyButton,
  Avatar,
  ErrorText,
  Modal,
  useTask,
} from "./shared";
import { Join } from "./accounts/Login";
import { Top } from "./Host";
import { Draw, Receipt } from "./Draw";
import { useRoom } from "./auction/useRoom";
import { History, ActionModal, Tools, Waiting } from "./auction/Controls";

function BidBox({ room, total, disabled }) {
  const t = useText(),
    { busy, run, error, err } = useTask(),
    [custom, edit] = useState(""),
    [confirm, ask] = useState(null);
  const waiting = useRef(null);
  const { step, value, token } = room;
  const floor = total + step;
  function send(amount) {
    if (amount < floor || amount > value || !Number.isInteger(amount))
      return err("Bid changed. Check the latest amount.");
    ask(null);
    run(async () => {
      if (waiting.current?.amount !== amount)
        waiting.current = { amount, key: crypto.randomUUID() };
      await api(pathFor(token) + "/bid", waiting.current);
      waiting.current = null;
      edit("");
    });
  }
  if (floor > value)
    return (
      <section className="panel inside">
        {t("The maximum bid has been reached.", "अधिकतम बोली लग चुकी है।")}
      </section>
    );
  return (
    <section className="panel inside bidbox">
      <div className="between">
        <h2>{t("Place a bid", "बोली लगाएँ")}</h2>
        <small>
          {t("Min.", "न्यूनतम")} {money(floor)}
        </small>
      </div>
      <div className="fields my-3">
        {[1, 2].map((x) => (
          <button
            key={x}
            className={x === 1 ? "primary" : "soft"}
            disabled={busy || disabled || total + step * x > value}
            onClick={() => send(total + step * x)}
          >
            +{money(step * x)} <span>→ {money(total + step * x)}</span>
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          Number(custom) > total + step * 2
            ? ask(Number(custom))
            : send(Number(custom));
        }}
      >
        <div className="currency grow">
          <span>₹</span>
          <input
            type="number"
            min={floor}
            max={value}
            required
            inputMode="numeric"
            placeholder={t("Custom total bid", "अपनी कुल बोली डालें")}
            aria-label={t("Custom total bid", "कुल बोली")}
            value={custom}
            onChange={(e) => edit(e.target.value)}
          />
        </div>
        <button className="secondary" disabled={busy || disabled}>
          {t("Bid", "बोली लगाएँ")}
          <ArrowUpRight />
        </button>
      </form>
      <ErrorText text={error} />
      {confirm !== null && (
        <Modal
          title={t("Confirm your bid", "बोली की पुष्टि करें")}
          close={() => ask(null)}
        >
          <div className="stack">
            <p>
              {t("Your bid is ", "आपकी बोली ")}
              <b>{money(confirm)}</b>
              {t(". If you win, you will receive ", " है। जीतने पर आपको मिलेंगे ")}
              <b>{money(value - confirm)}</b>.
            </p>
            <button
              className="primary"
              disabled={disabled || busy}
              onClick={() => send(confirm)}
            >
              {t("Confirm", "पुष्टि करें")} {money(confirm)}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export default function Room({ token, home, go, refreshHome }) {
  const host = !!home,
    t = useText();
  const { room, status, now, refresh } = useRoom(token, host);
  const [action, act] = useState(null),
    [switching, switchUser] = useState(false);
  if (status === "gone" || (room && now >= room.expiry))
    return (
      <Notice title={t("Link unavailable", "लिंक उपलब्ध नहीं है")}>
        <p>
          {t(
            "This invitation has expired or been closed by the host.",
            "यह निमंत्रण समाप्त हो गया है या संचालक ने इसे बंद कर दिया है।",
          )}
        </p>
        {host && (
          <button className="secondary" onClick={() => go("Auctions")}>
            {t("Back to auctions", "नीलामी पर लौटें")}
          </button>
        )}
      </Notice>
    );
  if (status === "login" || switching)
    return host ? (
      <Notice title={t("Session ended", "सत्र समाप्त")}>
        <a href="/">{t("Sign in again", "दोबारा साइन इन करें")}</a>
      </Notice>
    ) : (
      <Join token={token} />
    );
  if (!room)
    return (
      <Notice
        title={
          status === "offline"
            ? t("Reconnecting…", "फिर जुड़ रहे हैं…")
            : t("Opening auction…", "नीलामी खुल रही है…")
        }
      />
    );
  const { bids, end, value, step, minimum, me, result, pool, draw } = room;
  const find = (id) => pool.find((m) => m.id === id)?.name;
  const latest = bids.find((b) => !b.reversed_at),
    total = latest?.amount ?? minimum;
  const left = Math.max(0, Math.ceil(end - now));
  const active = room.status === "ACTIVE";
  const drawing = draw && (!result || now < result.finished + 5);
  const ended = result && !drawing;
  const winner = ended ? result.winner : latest?.member;
  const url = invite(token);
  const publicRoom = room.masked
    ? {
        ...room,
        pool: pool.map((p) => ({
          ...p,
          name: t("Bidder", "बोलीदाता") + " #" + p.number,
        })),
      }
    : room;
  const name = (id) => publicRoom.pool.find((m) => m.id === id)?.name;
  function done(saved) {
    if (saved && action.kind === "expire") go("Auctions");
    else if (saved) refresh();
    act(null);
  }
  return (
    <>
      <Top
        home={home}
        tab="Auctions"
        go={go}
        name={host ? home.host : name(me)}
        switchUser={host ? null : () => switchUser(true)}
      />
      <main
        className={"container workspace " + (!host && active ? "bidding" : "")}
      >
        {host && (
          <button className="textbtn back" onClick={() => go("Auctions")}>
            <ArrowLeft />
            {t("All auctions", "सभी नीलामियाँ")}
          </button>
        )}
        <div className="between roomtitle">
          <div className="row">
            <h1>{room.name}</h1>
            <span className={"badge " + room.status}>
              {ended
                ? t("Ended", "समाप्त")
                : drawing
                  ? t("Lucky draw", "लकी ड्रॉ")
                  : left
                    ? t("Live", "जारी")
                    : t("Closing", "बंद हो रही है")}
            </span>
          </div>
          {host && (
            <CopyButton value={url}>{t("Copy link", "लिंक कॉपी करें")}</CopyButton>
          )}
        </div>
        {status === "offline" && (
          <div className="error mb-3">
            {t("Reconnecting to live bids…", "नीलामी से फिर जुड़ रहे हैं…")}
          </div>
        )}
        <div className="layout">
          <div className="stack leftcol">
            <section className="score">
              <svg
                viewBox="0 0 650 240"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {Array.from({ length: 30 }, (_, i) => (
                  <path
                    key={i}
                    d={
                      "M " +
                      (100 + i * 9) +
                      " 255 Q 380 " +
                      (110 - i * 7) +
                      " 530 " +
                      (198 - i * 2) +
                      " T 715 " +
                      (20 + i * 6)
                    }
                  />
                ))}
              </svg>
              <div className="between">
                <span>
                  {ended && latest
                    ? t("Winning bid", "विजयी बोली")
                    : latest
                      ? t("Highest bid", "सबसे ऊँची बोली")
                      : t("Minimum bid", "न्यूनतम बोली")}
                </span>
                <span className="row">
                  <Timer />
                  {ended
                    ? t("Closed", "बंद")
                    : drawing
                      ? t("Draw", "ड्रॉ")
                      : timeLeft(left)}
                </span>
              </div>
              <strong key={total}>{money(total)}</strong>
              <div className="row leader">
                {winner ? (
                  <>
                    <Crown />
                    {ended
                      ? t("Winner", "विजेता")
                      : t("Leading", "सबसे आगे")} · {name(winner)}
                    {winner === me ? t(" (you)", " (आप)") : ""}
                  </>
                ) : drawing ? (
                  t("No bids were placed", "कोई बोली नहीं लगी")
                ) : (
                  t("Waiting for the first bid", "पहली बोली का इंतज़ार")
                )}
              </div>
              <div className="scorefoot between">
                <span>
                  {t("Total value", "कुल राशि")} <b>{money(value)}</b>
                </span>
                <span>
                  {active
                    ? t("Next bid", "अगली बोली")
                    : t("Minimum bid", "न्यूनतम बोली")}{" "}
                  <b>
                    {active
                      ? total + step <= value
                        ? money(total + step)
                        : t("Limit", "सीमा")
                      : money(minimum)}
                  </b>
                </span>
              </div>
            </section>
            {host && (
              <div className="mobileTools">
                {active && <Tools room={room} act={act} />}
                <Waiting room={room} />
              </div>
            )}
            {!host && active && (
              <>
                <BidBox
                  room={room}
                  total={total}
                  disabled={!left || status !== "online"}
                />
                {(room.masked || room.buffer > 0) && (
                  <small className="policy">
                    {room.masked &&
                      t(
                        "Names appear after bidding closes. ",
                        "बोली बंद होने पर नाम दिखेंगे। ",
                      )}
                    {room.buffer > 0 &&
                      t(
                        "Each bid adds " + room.buffer + " seconds.",
                        "हर बोली पर " + room.buffer + " सेकंड बढ़ेंगे।",
                      )}
                  </small>
                )}
              </>
            )}
            {drawing ? (
              <Draw room={room} now={now} host={host} />
            ) : (
              <>
                <section className="panel inside math">
                  <h2>
                    {ended
                      ? t("Final settlement", "अंतिम हिसाब")
                      : t("Payout breakdown", "भुगतान का हिसाब")}
                  </h2>
                  <div className="between">
                    <span>{t("Minimum bid", "न्यूनतम बोली")}</span>
                    <b>{money(minimum)}</b>
                  </div>
                  <div className="between">
                    <span>{t("Surplus bid", "अतिरिक्त बोली")}</span>
                    <b>+ {money(total - minimum)}</b>
                  </div>
                  <div className="between">
                    <span>{t("Total bid", "कुल बोली")}</span>
                    <b>{money(total)}</b>
                  </div>
                  <div className="between sum">
                    <div>
                      <b>{t("Winner receives", "विजेता को मिलेंगे")}</b>
                      <small>
                        {money(value)} − {money(total)}
                      </small>
                    </div>
                    <strong>{money(value - total)}</strong>
                  </div>
                </section>
                {ended && result.receipt && <Receipt room={room} />}
              </>
            )}
            <History room={publicRoom} host={host} active={active} act={act} />
          </div>
          <aside className="stack">
            {host && (
              <>
                <div className="desktopTools">
                  {active && <Tools room={room} act={act} />}
                  <Waiting room={room} />
                </div>
                <section className="panel inside stack compact">
                  <h2 className="row">
                    <Link2 />
                    {t("Private invite", "निजी निमंत्रण")}
                  </h2>
                  {room.group && <p>{room.group}</p>}
                  <CopyButton
                    cls="primary"
                    value={
                      t(
                        "Join our private auction on Bolify with your mobile number and PIN.",
                        "अपने मोबाइल नंबर और पिन से Bolify पर हमारी निजी नीलामी में जुड़ें।",
                      ) +
                      "\n" +
                      url
                    }
                  >
                    {t("Copy WhatsApp invite", "WhatsApp निमंत्रण कॉपी करें")}
                  </CopyButton>
                  <small>
                    {t("Link expires ", "लिंक की समाप्ति ")}
                    {new Date(room.expiry * 1000).toLocaleString(
                      t("en-IN", "hi-IN"),
                      {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      },
                    )}
                  </small>
                </section>
              </>
            )}
            <section className="panel">
              <div className="between sectionhead">
                <h2 className="row">
                  <Users />
                  {t("Members", "सदस्य")}
                </h2>
                <small>
                  {pool.filter((m) => m.online).length}/{pool.length}{" "}
                  {t("online", "ऑनलाइन")}
                </small>
              </div>
              {publicRoom.pool.map((m) => (
                <div className="listrow" key={m.id}>
                  <span className="number">#{m.number}</span>
                  <div className="grow">
                    <b>
                      {m.name}
                      {m.id === me ? t(" (you)", " (आप)") : ""}
                    </b>
                    {host && <small>+91 {m.phone}</small>}
                  </div>
                  <span
                    className={m.online ? "dot on" : "dot"}
                    aria-label={
                      m.online ? t("Online", "ऑनलाइन") : t("Offline", "ऑफ़लाइन")
                    }
                  />
                </div>
              ))}
            </section>
            {host && (
              <button
                className="danger textbtn"
                onClick={() => act({ kind: "expire" })}
              >
                <LockKeyhole />
                {t("Expire link now", "लिंक अभी बंद करें")}
              </button>
            )}
          </aside>
        </div>
      </main>
      {action && (
        <ActionModal
          room={room}
          home={home}
          refresh={refreshHome}
          action={action}
          close={done}
        />
      )}
    </>
  );
}
