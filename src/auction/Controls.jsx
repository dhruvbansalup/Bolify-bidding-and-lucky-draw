import { sound } from "../audio/engine";
import React, { useState, useRef } from "react";
import {
  UserPlus,
  Timer,
  Settings2,
  Square,
  UserCheck,
  LockKeyhole,
  Link2,
  Undo2,
} from "lucide-react";
import { api, pathFor, invite } from "../api";
import { useText } from "../i18n";
import {
  Avatar,
  CopyButton,
  ErrorText,
  Modal,
  useTask,
  money,
  clock,
} from "../shared";
import { RuleInputs } from "./Create";
import { Picker, MemberForm } from "../accounts/Directory";

export function ActionModal({ room, home, refresh, action, close }) {
  const { busy, error, run } = useTask(),
    t = useText();
  const [pool, select] = useState([]),
    [adding, add] = useState(false);
  const pending = useRef({});
  const { kind, bid } = action;
  const title = {
    reopen: t("Reopen auction", "नीलामी फिर खोलें"),
    delete: t("Delete permanently", "हमेशा के लिए हटाएँ"),
    extend: t("Add time", "समय बढ़ाएँ"),
    settings: t("Auction settings", "नीलामी की सेटिंग"),
    invite: t("Add members", "सदस्य जोड़ें"),
    reverse: t("Reverse bid", "बोली रद्द करें"),
    finish: t("End auction", "नीलामी समाप्त करें"),
    expire: t("Expire link now", "लिंक अभी बंद करें"),
  }[kind];
  function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    const data = { kind, cycle: room.cycle };
    if (kind === "invite") data.members = pool;
    if (kind === "extend" || kind === "reopen")
      data.seconds = Number(values.seconds);
    if (kind === "reopen") data.confirmed = true;
    if (kind === "settings") {
      data.buffer = Number(values.buffer);
      data.hidden = !!values.hidden;
    }
    if (kind === "reverse") {
      data.bid_id = bid.id;
      data.reason = values.reason;
    }
    const req = JSON.stringify(data);
    if (pending.current.req !== req)
      pending.current = { req, key: crypto.randomUUID() };
    run(async () => {
      if (kind === "expire")
        await api(pathFor(room.token) + "/expire", { cycle: room.cycle });
      else if (kind === "delete")
        await api(pathFor(room.token) + "/delete", {
          confirmed: true,
          cycle: room.cycle,
          password: values.password,
        });
      else
        await api(pathFor(room.token) + "/control", {
          ...data,
          key: pending.current.key,
        });
      if (kind === "delete") sound("remove");
      if (kind === "expire") sound("closed", "live");
      close(true);
    });
  }
  const members = home.members.filter(
    (m) => !room.pool.some((p) => p.id === m.id),
  );
  return (
    <>
      <Modal title={title} close={() => close(false)}>
        <form className="stack" onSubmit={submit}>
          {kind === "invite" && (
            <>
              <p>
                {t(
                  "They can join with the existing link. Saved groups stay unchanged.",
                  "वे मौजूदा लिंक से जुड़ सकते हैं। सहेजे हुए समूह नहीं बदलेंगे।",
                )}
              </p>
              <Picker
                members={members}
                selected={pool}
                select={select}
                add={() => add(true)}
              />
            </>
          )}
          {kind === "delete" && (
            <>
              <p>
                <b>{room.name}</b>
              </p>
              <p>
                {t(
                  "This removes the auction, all bids, results and activity from the database. Members and saved groups stay. This cannot be undone.",
                  "नीलामी, सभी बोलियाँ, नतीजे और गतिविधियाँ हमेशा के लिए हट जाएँगे। सदस्य और समूह बने रहेंगे। इसे वापस नहीं किया जा सकता।",
                )}
              </p>
              <label>
                {t("Current password", "मौजूदा पासवर्ड")}
                <input
                  type="password"
                  name="password"
                  required
                  maxLength={128}
                  autoComplete="current-password"
                />
              </label>
            </>
          )}
          {kind === "reopen" && (
            <>
              <p>
                {t(
                  "Everyone can bid again, including members who stopped. All valid bids stay in place.",
                  "सभी सदस्य फिर से बोली लगा सकेंगे। पहले की सभी मान्य बोलियाँ बनी रहेंगी।",
                )}
              </p>
              <div className="confirmationFacts">
                {room.result && (
                  <span>
                    {t(
                      "The previous result will move to Activity. A new result will be calculated when bidding ends.",
                      "पिछला नतीजा गतिविधि में रहेगा। बोली बंद होने पर नया नतीजा तय होगा।",
                    )}
                  </span>
                )}
                {room.status === "LUCKY_DRAW" && (
                  <span>
                    {t(
                      "The current draw will be cancelled.",
                      "मौजूदा लकी ड्रॉ रद्द होगा।",
                    )}
                  </span>
                )}
                <b>
                  {room.expired
                    ? t(
                        "A new invitation link will be issued.",
                        "नया निमंत्रण लिंक मिलेगा।",
                      )
                    : t(
                        "Members can use the same link.",
                        "सदस्य इसी लिंक का उपयोग कर सकेंगे।",
                      )}
                </b>
              </div>
            </>
          )}
          {["extend", "reopen"].includes(kind) && (
            <>
              {kind === "extend" && (
                <p>
                  {t(
                    "The countdown and link expiry will both move forward.",
                    "नीलामी और लिंक दोनों की अवधि बढ़ेगी।",
                  )}
                </p>
              )}
              <label>
                {t("Seconds to add", "कितने सेकंड बढ़ाएँ")}
                <input
                  type="number"
                  name="seconds"
                  inputMode="numeric"
                  required
                  min={kind === "reopen" ? 10 : 1}
                  max="86400"
                  defaultValue="60"
                />
              </label>
              <div className="fields">
                {[30, 60, 120, 300].map((n) => (
                  <button
                    type="button"
                    className="soft"
                    key={n}
                    onClick={(e) =>
                      (e.currentTarget.form.elements.seconds.value = n)
                    }
                  >
                    +{n}
                    {t("s", "से")}
                  </button>
                ))}
              </div>
            </>
          )}
          {kind === "settings" && (
            <>
              <RuleInputs buffer={room.buffer} hidden={room.hidden} />
              <p>
                {t(
                  "Changes take effect immediately. Names already seen cannot be made private again.",
                  "बदलाव तुरंत लागू होंगे। पहले दिखे नाम फिर से गोपनीय नहीं हो सकते।",
                )}
              </p>
            </>
          )}
          {kind === "finish" && (
            <p>
              {room.bids.some((b) => !b.reversed_at)
                ? t(
                    "Stop bidding and settle at the current highest valid bid?",
                    "बोली रोककर सबसे ऊँची मान्य बोली पर नतीजा तय करें?",
                  )
                : t(
                    "No valid bids remain. Close bidding and open the two-minute draw countdown? You can start it sooner.",
                    "कोई मान्य बोली नहीं है। बोली बंद करके ड्रॉ की दो मिनट की उलटी गिनती शुरू करें? आप ड्रॉ पहले भी शुरू कर सकते हैं।",
                  )}
            </p>
          )}
          {kind === "reverse" && (
            <>
              <div className="calc">
                <b>
                  {room.pool.find((p) => p.id === bid.member).name} ·{" "}
                  {money(bid.amount)}
                </b>
                <small>{clock(bid.at)}</small>
              </div>
              <p>
                {t(
                  "The highest remaining bid will lead. The entry stays in history. Time already added is kept.",
                  "बाकी बोलियों में सबसे ऊँची बोली आगे रहेगी। यह रिकॉर्ड और जोड़ा गया समय बने रहेंगे।",
                )}
              </p>
              <label>
                {t("Reason for reversal", "रद्द करने का कारण")}
                <input
                  required
                  name="reason"
                  maxLength="140"
                  placeholder={t(
                    "e.g. Amount entered by mistake",
                    "जैसे गलती से राशि दर्ज हुई",
                  )}
                />
              </label>
              <small>
                {t(
                  "The reason will be visible to members after bidding.",
                  "बोली समाप्त होने पर सदस्य कारण देख सकेंगे।",
                )}
              </small>
            </>
          )}
          {kind === "expire" && (
            <p>
              {t(
                "This closes the member link immediately. You can still see the auction in History and reopen it with a fresh link.",
                "सदस्यों का लिंक तुरंत बंद हो जाएगा। आप इतिहास में नीलामी देख सकेंगे और नए लिंक से फिर खोल सकेंगे।",
              )}
            </p>
          )}
          <ErrorText text={error} />
          <button
            className={
              "primary " +
              (["finish", "reverse", "expire", "delete"].includes(kind)
                ? "red"
                : "")
            }
            disabled={busy || (kind === "invite" && !pool.length)}
          >
            {kind === "reopen"
              ? t("Resume auction", "नीलामी फिर शुरू करें")
              : kind === "delete"
                ? t("Confirm deletion", "हटाने की पुष्टि करें")
                : kind === "settings"
                  ? t("Save changes", "बदलाव सहेजें")
                  : title}
          </button>
        </form>
      </Modal>
      {adding && (
        <MemberForm
          close={() => add(false)}
          refresh={refresh}
          onAdded={(id) => select([...pool, id])}
        />
      )}
    </>
  );
}

export function Tools({ room, act }) {
  const t = useText();
  return (
    <section className="panel inside">
      <h2>{t("Host controls", "संचालक के विकल्प")}</h2>
      <div className="toolgrid">
        {[
          [Timer, "extend", t("Add time", "समय बढ़ाएँ")],
          [UserPlus, "invite", t("Add members", "सदस्य जोड़ें")],
          [Settings2, "settings", t("Settings", "सेटिंग")],
          [Square, "finish", t("End auction", "नीलामी समाप्त करें")],
        ].map(([Icon, key, text]) => (
          <button
            onClick={() => act({ kind: key })}
            key={key}
            className={"secondary " + (key === "finish" ? "danger" : "")}
          >
            <Icon />
            {text}
          </button>
        ))}
      </div>
      <small>
        {room.buffer
          ? t(
              "Each bid adds " + room.buffer + "s.",
              "हर बोली पर " + room.buffer + " सेकंड बढ़ेंगे।",
            )
          : t("Bid buffer off.", "अतिरिक्त समय बंद है।")}{" "}
        {room.hidden
          ? t("Names hidden from members.", "सदस्यों से नाम छिपे हैं।")
          : t("Names visible.", "नाम दिख रहे हैं।")}
      </small>
    </section>
  );
}
export function Waiting({ room }) {
  const t = useText(),
    { busy, error, run } = useTask();
  function decide(entry, decision) {
    run(async () => {
      await api(
        pathFor(room.token) + "/entry/" + entry.key + "/" + decision,
        {},
      );
      sound(decision === "approved" ? "saved" : "remove");
    });
  }
  if (!room.waiting.length) return null;
  return (
    <section className="panel inside stack">
      <h2 className="row">
        <UserCheck />
        {t("Waiting room", "प्रतीक्षा कक्ष")}
      </h2>
      <p>
        {t("Confirm each code before approving.", "अनुमति देने से पहले कोड जाँचें।")}
      </p>
      {room.waiting.map((w) => {
        const m = room.pool.find((p) => p.id === w.member);
        return (
          <div className="calc" key={w.key}>
            <div className="between">
              <b>{m.name}</b>
              <b>{w.code}</b>
            </div>
            <small>+91 {m.phone}</small>
            <div className="fields mt-3">
              <button
                disabled={busy}
                className="primary"
                onClick={() => decide(w, "approved")}
              >
                {t("Approve", "स्वीकार करें")}
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => decide(w, "rejected")}
              >
                {t("Reject", "अस्वीकार करें")}
              </button>
            </div>
          </div>
        );
      })}
      <ErrorText text={error} />
    </section>
  );
}
export function History({ room, act, host, active }) {
  const t = useText(),
    [log, show] = useState(false);
  const valid = room.bids.filter((b) => !b.reversed_at);
  const leading = valid[0];
  const nameForSlot = (slot) => {
    const member = room.pool.find((m) => m.number === slot);
    return member && !room.masked ? member.name + " · #" + slot : "#" + slot;
  };
  const timeline = [
    ...room.events,
    ...room.bids.map((b) => ({ kind: "bid", at: b.at, detail: b })),
    { kind: "start", at: room.start, detail: {} },
    ...(room.result
      ? [{ kind: "settled", at: room.result.finished, detail: room.result }]
      : []),
    ...(room.expired &&
    !room.events.some(
      (e) => e.kind === "expire" && Math.abs(e.at - room.expiry) < 1,
    )
      ? [{ kind: "expired", at: room.expiry, detail: {} }]
      : []),
  ].sort((a, b) => b.at - a.at);
  const resultText = (result) =>
    (room.pool.find((m) => m.id === result.winner)?.name ?? "") +
    " · " +
    money(result.payout);
  const eventName = (e) =>
    ({
      start: t("Auction started", "नीलामी शुरू हुई"),
      start_draw: t("Draw started by host", "संचालक ने ड्रॉ शुरू किया"),
      bid:
        (e.detail.via_host
          ? t("Bid placed by host", "संचालक ने बोली लगाई")
          : t("Bid", "बोली")) +
        " · " +
        room.pool.find((m) => m.id === e.detail.member)?.name +
        " · " +
        money(e.detail.amount),
      settled: t("Winner", "विजेता") + " · " + resultText(e.detail),
      expired: t("Invitation expired", "निमंत्रण समाप्त"),
      expire: t("Link closed by host", "संचालक ने लिंक बंद किया"),
      resume:
        t("Bidding restored for ", "बोली बहाल हुई · ") +
        nameForSlot(e.detail.slot),
      reopen:
        t("Reopened for everyone", "सभी के लिए फिर खुली") +
        " · " +
        e.detail.seconds +
        t("s", " सेकंड"),
      invite: t(
        e.detail.count + " members added",
        e.detail.count + " सदस्य जोड़े गए",
      ),
      settings:
        t("Settings updated", "सेटिंग बदली गई") +
        " · +" +
        e.detail.buffer +
        t("s per bid", " सेकंड प्रति बोली") +
        " · " +
        (e.detail.hidden
          ? t("Names hidden", "नाम छिपे")
          : t("Names visible", "नाम दिखे")),
      checkout:
        (e.detail.actor === "host"
          ? t("Host stopped bidding for ", "संचालक ने बोली रोकी · ")
          : t("Stopped bidding · ", "बोली रोकी · ")) +
        nameForSlot(e.detail.slot),
      all_out: t(
        "Everyone stopped bidding.",
        "सभी ने बोली रोक दी। नीलामी बंद हुई।",
      ),
      finish: t("Ended by host", "संचालक ने नीलामी समाप्त की"),
      reverse:
        t("Reversed bid", "बोली रद्द हुई") + " · " + money(e.detail.amount),
      extend:
        t("Time added", "समय बढ़ाया गया") +
        " · +" +
        e.detail.seconds +
        t("s", " सेकंड"),
    })[e.kind];
  return (
    <section className="panel history">
      <div className="between sectionhead">
        <h2>
          {t("Bid history", "बोली का इतिहास")}{" "}
          <span className="count">{valid.length}</span>
        </h2>
        <button className="textbtn" onClick={() => show(!log)}>
          {log ? t("Show bids", "बोलियाँ दिखाएँ") : t("Activity", "गतिविधि")}
        </button>
      </div>
      {log ? (
        timeline.length ? (
          timeline.map((e, i) => (
            <div key={i} className="listrow">
              <div className="grow">
                {eventName(e)}
                {host && e.detail.previous && (
                  <small>
                    {t("Previous winner", "पिछला विजेता")} ·{" "}
                    {resultText(e.detail.previous)} ·{" "}
                    {new Date(e.detail.previous.finished * 1000).toLocaleString(
                      t("en-IN", "hi-IN"),
                      { dateStyle: "medium", timeStyle: "short" },
                    )}
                  </small>
                )}
                {e.detail.draw_cancelled && (
                  <small>{t("Draw cancelled", "ड्रॉ रद्द हुआ")}</small>
                )}
                {e.detail.new_link && (
                  <small>{t("New link issued", "नया लिंक जारी हुआ")}</small>
                )}
              </div>
              <small className="right">
                {new Date(e.at * 1000).toLocaleDateString(t("en-IN", "hi-IN"), {
                  day: "numeric",
                  month: "short",
                })}
                <br />
                {clock(e.at)}
              </small>
            </div>
          ))
        ) : (
          <p className="empty">
            {t("No activity yet.", "अभी तक कोई बदलाव नहीं।")}
          </p>
        )
      ) : (
        <>
          {!room.bids.length && (
            <p className="empty">{t("No bids placed.", "कोई बोली नहीं लगी।")}</p>
          )}
          {room.bids.map((b) => {
            const m = room.pool.find((p) => p.id === b.member);
            return (
              <div
                className={
                  "bidrow " +
                  (b.reversed_at ? "reversed" : leading === b ? "highest" : "")
                }
                key={b.id}
              >
                <span className="number">#{m.number}</span>
                <div className="grow">
                  <b>
                    {m.name}
                    {m.id === room.me ? t(" (you)", " (आप)") : ""}
                  </b>
                  <small>
                    {clock(b.at)}
                    {b.buffer ? " · +" + b.buffer + t("s", " से") : ""}
                  </small>
                  {b.via_host && (
                    <small className="byHost">
                      {t("Placed by host", "संचालक ने लगाई")}
                    </small>
                  )}
                  {b.reversed_at && (
                    <small className="danger">
                      {t("Reversed", "रद्द")} · {clock(b.reversed_at)}{" "}
                      {b.reason && "· " + b.reason}
                    </small>
                  )}
                </div>
                <div className="right">
                  <b>{money(b.amount)}</b>
                  <small>
                    {b.reversed_at
                      ? ""
                      : leading === b
                        ? active
                          ? t("Leading", "सबसे आगे")
                          : t("Winning bid", "विजयी बोली")
                        : "+" + money(b.increase)}
                  </small>
                </div>
                {host && active && (
                  <div>
                    {!b.reversed_at && (
                      <button
                        className="icon"
                        title={t("Reverse bid", "बोली रद्द करें")}
                        aria-label={
                          t("Reverse bid", "बोली रद्द करें") + " " + b.amount
                        }
                        onClick={() => act({ kind: "reverse", bid: b })}
                      >
                        <Undo2 />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
