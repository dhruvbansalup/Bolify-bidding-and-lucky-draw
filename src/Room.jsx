import React, { useState } from "react";
import {
  Timer,
  Crown,
  ArrowLeft,
  Link2,
  LockKeyhole,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { invite } from "./api";
import { useText } from "./i18n";
import { money, timeLeft, Notice, CopyButton } from "./shared";
import { Join } from "./accounts/Login";
import { Top } from "./Host";
import { revealTime } from "./auction/wheel";
import { Draw, Receipt } from "./Draw";
import { useAuctionSounds } from "./audio/useAuctionSounds";
import { useRoom } from "./auction/useRoom";
import { History, ActionModal, Tools, Waiting } from "./auction/Controls";

import { BidPanel, Roster } from "./auction/Participation";

export default function Room({ token, home, go, refreshHome, onJoined }) {
  const host = !!home,
    t = useText();
  const { room, status, now, refresh, clock } = useRoom(token, host);
  const [action, setAction] = useState(null),
    [switching, switchUser] = useState(false);
  useAuctionSounds(room, switching ? "switching" : status, now);
  if (status === "gone" || (!host && room && now >= room.expiry))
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
      <Join token={token} onJoined={onJoined} />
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
  const watching = pool.find((m) => m.id === me)?.checked_out;
  const latest = bids.find((b) => !b.reversed_at),
    total = latest?.amount ?? minimum;
  const left = Math.max(0, Math.ceil(end - now));
  const active = room.status === "ACTIVE";
  const expired = room.expired || now >= room.expiry;
  const drawing = !expired && draw && now < revealTime(room);
  const ended = result && !drawing;
  const winner = ended ? result.winner : latest?.member;
  const url = invite(room.invitation);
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
  const act = (value) =>
    setAction(value ? { cycle: room.cycle, ...value } : null);
  function done(saved) {
    if (saved && ["delete", "expire"].includes(action.kind)) go("History");
    else if (saved) refresh();
    act(null);
  }
  return (
    <>
      <Top
        home={home}
        tab={expired ? "History" : "Auctions"}
        go={go}
        name={host ? home.host : name(me)}
        switchUser={host ? null : () => switchUser(true)}
      />
      <main
        className={
          "container workspace " +
          (!host && active && !watching ? "bidding" : "")
        }
      >
        {host && (
          <button
            className="textbtn back"
            onClick={() => go(expired ? "History" : "Auctions")}
          >
            <ArrowLeft />
            {expired
              ? t("Auction history", "नीलामी का इतिहास")
              : t("All auctions", "सभी नीलामियाँ")}
          </button>
        )}
        <div className="between roomtitle">
          <div className="row">
            <h1>{room.name}</h1>
            <span className={"badge " + room.status}>
              {expired
                ? t("Link closed", "लिंक बंद")
                : ended
                  ? t("Ended", "समाप्त")
                  : drawing
                    ? t("Lucky draw", "लकी ड्रॉ")
                    : left
                      ? t("Live", "जारी")
                      : t("Closing", "बंद हो रही है")}
            </span>
          </div>
          {host && !expired && (
            <CopyButton value={url}>{t("Copy link", "लिंक कॉपी करें")}</CopyButton>
          )}
        </div>
        {host && !active && !drawing && (
          <div className="reopenBar">
            <div className="grow">
              <b>
                {expired
                  ? t(
                      "Only you can see this record",
                      "यह रिकॉर्ड केवल आप देख सकते हैं",
                    )
                  : t("Bidding has ended", "बोली बंद हो गई है")}
              </b>
              <small>
                {new Date(room.start * 1000).toLocaleString(
                  t("en-IN", "hi-IN"),
                  { dateStyle: "medium", timeStyle: "short" },
                )}{" "}
                · {room.count} {t("invited", "आमंत्रित")}
              </small>
            </div>
            <button
              className="primary"
              disabled={status !== "online"}
              onClick={() => act({ kind: "reopen", cycle: room.cycle })}
            >
              <RotateCcw />
              {t("Reopen auction", "नीलामी फिर खोलें")}
            </button>
          </div>
        )}
        {host &&
          active &&
          room.events.find((e) => e.kind === "reopen")?.detail.new_link && (
            <p className="closedNotice">
              {t(
                "New invitation ready. Share the new link with the group. The old link stays closed.",
                "नया निमंत्रण तैयार है। समूह को नया लिंक भेजें। पुराना लिंक बंद रहेगा।",
              )}
            </p>
          )}
        {room.remaining === 0 && !active && !drawing && (
          <div className="closedNotice" role="status">
            {t(
              "Everyone stopped bidding. The auction closed early.",
              "सभी ने बोली रोक दी है। नीलामी समय से पहले बंद हो गई।",
            )}
          </div>
        )}
        {status === "offline" && (
          <div className="error mb-3">
            {t("Reconnecting to live bids…", "नीलामी से फिर जुड़ रहे हैं…")}
          </div>
        )}
        <div className="layout">
          <div className="stack leftcol">
            {drawing || (draw && result) ? (
              <Draw
                key={room.cycle}
                room={room}
                now={now}
                clock={clock}
                host={host}
                refresh={refresh}
                enabled={status === "online"}
              />
            ) : (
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
                    {ended || expired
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
            )}
            {host && drawing && (
              <button
                className="textbtn"
                onClick={() => act({ kind: "reopen" })}
              >
                <RotateCcw />
                {t("Reopen auction", "नीलामी फिर खोलें")}
              </button>
            )}
            {host && (
              <div className="mobileTools">
                {active && <Tools room={room} act={act} />}
                <Waiting room={room} />
              </div>
            )}
            {!host && active && (
              <>
                <BidPanel
                  key={
                    room.cycle + "-" + pool.find((m) => m.id === me)?.revision
                  }
                  room={room}
                  refresh={refresh}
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
            {!drawing && (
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
            <History
              room={drawing ? { ...publicRoom, result: null } : publicRoom}
              host={host}
              active={active}
              act={act}
            />
          </div>
          <aside className="stack">
            {host && (
              <>
                <div className="desktopTools">
                  {active && <Tools room={room} act={act} />}
                  <Waiting room={room} />
                </div>
                {!expired && (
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
                    {drawing ? (
                      <small>
                        {t(
                          "Result viewing time starts when the wheel stops.",
                          "नतीजा देखने का समय पहिया रुकने पर शुरू होगा।",
                        )}
                      </small>
                    ) : (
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
                    )}
                  </section>
                )}
              </>
            )}
            <Roster
              key={room.cycle}
              room={publicRoom}
              host={host}
              enabled={left > 0 && status === "online"}
              refresh={refresh}
            />
            {host && !expired && (
              <button
                className="danger textbtn"
                onClick={() => act({ kind: "expire" })}
              >
                <LockKeyhole />
                {t("Expire link now", "लिंक अभी बंद करें")}
              </button>
            )}
            {host && !drawing && ["ENDED", "EXPIRED"].includes(room.status) && (
              <button
                className="danger textbtn deleteRoom"
                onClick={() => act({ kind: "delete", cycle: room.cycle })}
              >
                <Trash2 />
                {t("Delete permanently", "हमेशा के लिए हटाएँ")}
              </button>
            )}
          </aside>
        </div>
      </main>
      {action && action.cycle === room.cycle && (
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
