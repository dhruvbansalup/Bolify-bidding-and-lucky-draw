import { useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCheck,
  CirclePause,
  CirclePlay,
  Eye,
  Gavel,
  Users,
} from "lucide-react";
import { api, pathFor } from "../api";
import { useText } from "../i18n";
import { ErrorText, Modal, money, useTask } from "../shared";
import "./participation.css";

function StopButton({ room, member, host = false, disabled, refresh }) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const { busy, error, run, err } = useTask();
  const last = room.remaining === 1;
  const highest = room.bids.find((b) => !b.reversed_at);
  function submit() {
    run(async () => {
      await api(pathFor(room.token) + "/stop", {
        cycle: room.cycle,
        revision: member.revision,
        confirmed: true,
        ...(host ? { member_id: member.id } : {}),
      });
      setOpen(false);
      refresh();
    });
  }
  return (
    <>
      <button
        type="button"
        className="checkoutAction"
        aria-label={
          host
            ? t("Stop bidding for " + member.name, member.name + " की बोली रोकें")
            : t("Stop bidding", "बोली रोकें")
        }
        disabled={disabled || busy}
        onClick={() => {
          err("");
          setOpen(true);
        }}
      >
        <CirclePause />
        {t("Stop bidding", "बोली रोकें")}
      </button>
      {open && (
        <Modal
          title={
            host
              ? t("Stop bidding for this member?", "सदस्य की बोली रोकें?")
              : t("Stop bidding?", "बोली लगाना बंद करें?")
          }
          close={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div className="stack">
            {host && (
              <div className="checkoutPerson">
                <span className="number">#{member.number}</span>
                <div>
                  <b>{member.name}</b>
                  <small>+91 {member.phone}</small>
                </div>
              </div>
            )}
            <p>
              {host
                ? t(
                    "This member can keep watching. You can let them bid again at any time while bidding is open.",
                    "सदस्य नीलामी देख सकता है। बोली खुली रहने तक आप उसे फिर से बोली लगाने की अनुमति दे सकते हैं।",
                  )
                : t(
                    "You can keep watching. Ask the host if you want to bid again.",
                    "आप नीलामी देख सकते हैं। फिर से बोली लगाने के लिए संचालक से कहें।",
                  )}
            </p>
            <div className="confirmationFacts">
              {highest?.member === member.id && (
                <b>
                  {t("Current leading bid", "सबसे ऊँची बोली")} ·{" "}
                  {money(highest.amount)}
                </b>
              )}
              <span>
                {t(
                  "Accepted bids still count. Everyone remains eligible if a lucky draw is needed.",
                  "पहले की मान्य बोलियाँ बनी रहेंगी। लकी ड्रॉ होने पर सभी आमंत्रित सदस्य पात्र रहेंगे।",
                )}
              </span>
              {last && (
                <strong role="status">
                  {highest
                    ? t(
                        "No other bidders remain. The current highest valid bid will win immediately.",
                        "यह अंतिम सदस्य है। अभी सबसे ऊँची मान्य बोली जीत जाएगी।",
                      )
                    : t(
                        "No other bidders remain. The draw will start in two minutes unless the host starts it sooner.",
                        "यह अंतिम सदस्य है। लकी ड्रॉ दो मिनट में शुरू होगा। संचालक इसे पहले शुरू कर सकते हैं।",
                      )}
                </strong>
              )}
            </div>
            <ErrorText text={error} />
            <div className="dialogActions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                {t("Cancel", "रद्द करें")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={disabled || busy}
                onClick={submit}
              >
                {t("Confirm stop", "बोली रोकने की पुष्टि करें")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function BidPanel({ room, disabled, refresh, proxy, done }) {
  const t = useText();
  const { busy, error, run, err } = useTask();
  const [custom, edit] = useState("");
  const [review, ask] = useState(null);
  const pending = useRef(null);
  const mine = proxy || room.pool.find((m) => m.id === room.me);
  const latest = room.bids.find((b) => !b.reversed_at);
  const { step, value, token } = room;
  const total = latest?.amount ?? room.minimum;
  const floor = total + step;
  const currentId = latest?.id ?? null;
  const stale = review && review.expected_bid_id !== currentId;
  const blocked = busy || disabled;

  function preview(amount) {
    if (blocked) return;
    if (!Number.isInteger(amount) || amount < floor || amount > value)
      return err("Bid changed. Check the latest amount.");
    err("");
    ask({ amount, expected_bid_id: currentId });
  }
  function submit() {
    if (!review || stale || blocked) return;
    const { amount, expected_bid_id } = review;
    if (
      pending.current?.amount !== amount ||
      pending.current?.expected_bid_id !== expected_bid_id
    )
      pending.current = {
        amount,
        expected_bid_id,
        key: crypto.randomUUID(),
        cycle: room.cycle,
        revision: mine.revision,
        ...(proxy ? { member_id: mine.id } : {}),
        confirmed: true,
      };
    run(async () => {
      await api(
        pathFor(token) + (proxy ? "/host-bid" : "/bid"),
        pending.current,
      );
      pending.current = null;
      ask(null);
      edit("");
      done?.();
      refresh();
    });
  }
  if (mine.checked_out)
    return (
      <section className="panel inside watching" role="status">
        <Eye />
        <div>
          <h2>
            {mine.checked_out_by === "host"
              ? t("The host stopped your bidding", "संचालक ने आपकी बोली रोक दी है")
              : t("You’ve stopped bidding", "आपने बोली लगाना बंद कर दिया है")}
          </h2>
          <p>
            {t(
              "Your bids still count. Ask the host to resume bidding.",
              "आपकी बोलियाँ मान्य हैं। दोबारा बोली लगाने के लिए संचालक से कहें।",
            )}
          </p>
        </div>
      </section>
    );
  return (
    <section className={proxy ? "bidbox hostOffer" : "panel inside bidbox"}>
      {proxy ? (
        <div className="hostBidDetails">
          <div className="row">
            <span className="number">#{mine.number}</span>
            <div>
              <b>{mine.name}</b>
              <small>
                +91 {mine.phone} ·{" "}
                {mine.online ? t("Online", "ऑनलाइन") : t("Offline", "ऑफ़लाइन")}
              </small>
            </div>
          </div>
          <div className="between">
            <span>{t("Next bid", "अगली बोली")}</span>
            <b>
              {floor <= value ? money(floor) : t("Limit reached", "सीमा पूरी")}
            </b>
          </div>
        </div>
      ) : (
        <div className="between bidHeading">
          <h2>{t("Place a bid", "बोली लगाएँ")}</h2>
          <StopButton
            room={room}
            member={mine}
            disabled={blocked}
            refresh={refresh}
          />
        </div>
      )}
      {floor > value ? (
        <p>{t("The maximum bid has been reached.", "अधिकतम बोली लग चुकी है।")}</p>
      ) : (
        <>
          <div className="fields my-3">
            {[1, 2].map((x) => (
              <button
                type="button"
                key={x}
                className={x === 1 ? "primary" : "soft"}
                disabled={blocked || total + step * x > value}
                data-cue="review"
                onClick={() => preview(total + step * x)}
              >
                +{money(step * x)} <span>→ {money(total + step * x)}</span>
              </button>
            ))}
          </div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              preview(Number(custom));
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
            <button className="secondary" data-cue="review" disabled={blocked}>
              {t("Bid", "बोली लगाएँ")}
              <ArrowUpRight />
            </button>
          </form>
        </>
      )}
      {!review && <ErrorText text={error} />}
      {review && (
        <Modal
          title={
            proxy
              ? t("Confirm bid for ", "बोली की पुष्टि करें · ") + mine.name
              : t("Confirm your bid", "बोली की पुष्टि करें")
          }
          close={() => {
            if (!busy) ask(null);
          }}
        >
          <div className="stack">
            <div className="offerReview">
              <div className="row">
                <Gavel />
                {proxy
                  ? "#" + mine.number + " · " + mine.name
                  : t("Your total bid", "आपकी कुल बोली")}
              </div>
              <strong>{money(review.amount)}</strong>
              <div className="between">
                <span>
                  {proxy
                    ? t("If they win, they receive", "जीतने पर सदस्य को मिलेंगे")
                    : t("If you win, you receive", "जीतने पर आपको मिलेंगे")}
                </span>
                <b>{money(value - review.amount)}</b>
              </div>
            </div>
            {stale ? (
              <div role="alert" className="error">
                {t(
                  "The leading bid changed. Review the latest amount before bidding.",
                  "सबसे ऊँची बोली बदल गई है। फिर से बोली लगाने से पहले नई राशि देखें।",
                )}
              </div>
            ) : (
              <p>
                {proxy
                  ? t(
                      "Only confirm if this member asked you to bid. Everyone will see that the host placed this bid.",
                      "सदस्य के कहने पर ही पुष्टि करें। सभी को दिखेगा कि यह बोली संचालक ने लगाई है।",
                    )
                  : t(
                      "Your bid will be recorded when you confirm.",
                      "पुष्टि करते ही आपकी बोली दर्ज हो जाएगी।",
                    )}
              </p>
            )}
            {!stale && <ErrorText text={error} />}
            <div className="dialogActions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => ask(null)}
              >
                {t("Cancel", "रद्द करें")}
              </button>
              {stale ? (
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    ask(null);
                    edit("");
                  }}
                >
                  {t("Review latest bid", "नई बोली देखें")}
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  disabled={blocked}
                  onClick={submit}
                >
                  {t("Confirm", "पुष्टि करें")} {money(review.amount)}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function ResumeButton({ room, member, refresh, disabled }) {
  const [open, setOpen] = useState(false);
  const t = useText();
  const { busy, error, run, err } = useTask();
  function submit() {
    run(async () => {
      await api(pathFor(room.token) + "/control", {
        kind: "resume",
        key: crypto.randomUUID(),
        cycle: room.cycle,
        revision: member.revision,
        member_id: member.id,
        confirmed: true,
      });
      setOpen(false);
      refresh();
    });
  }
  return (
    <>
      <button
        className="checkoutAction resume"
        disabled={disabled || busy}
        aria-label={
          t("Resume bidding for ", "फिर से बोली की अनुमति दें · ") + member.name
        }
        onClick={() => {
          err("");
          setOpen(true);
        }}
      >
        <CirclePlay />
        {t("Resume", "बहाल करें")}
      </button>
      {open && (
        <Modal
          title={t("Resume bidding?", "फिर से बोली लगाने दें?")}
          close={() => !busy && setOpen(false)}
        >
          <div className="stack">
            <div className="checkoutPerson">
              <span className="number">#{member.number}</span>
              <div>
                <b>{member.name}</b>
                <small>+91 {member.phone}</small>
              </div>
            </div>
            <p>
              {t(
                "This member will be able to bid again immediately. Previous bids and the timer stay unchanged.",
                "सदस्य तुरंत फिर से बोली लगा सकेगा। पिछली बोलियाँ और समय नहीं बदलेंगे।",
              )}
            </p>
            <ErrorText text={error} />
            <div className="dialogActions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                {t("Cancel", "रद्द करें")}
              </button>
              <button
                className="primary"
                disabled={busy || disabled}
                onClick={submit}
              >
                {t("Resume bidding", "बोली बहाल करें")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function HostBidButton({ room, member, enabled, refresh }) {
  const t = useText();
  const [open, show] = useState(false);
  return (
    <>
      <button
        className="hostBidAction"
        disabled={!enabled}
        aria-label={t("Bid for ", "इनके लिए बोली लगाएँ · ") + member.name}
        onClick={() => show(true)}
      >
        <Gavel />
        {t("Place bid", "बोली लगाएँ")}
      </button>
      {open && (
        <Modal
          title={t("Bid for a member", "सदस्य की ओर से बोली")}
          close={() => show(false)}
        >
          <BidPanel
            room={room}
            proxy={member}
            done={() => show(false)}
            disabled={!enabled}
            refresh={refresh}
          />
        </Modal>
      )}
    </>
  );
}

export function Roster({ room, host, enabled, refresh }) {
  const t = useText();
  const active = room.status === "ACTIVE";
  const [filter, setFilter] = useState("all");
  const counts = new Map();
  for (const bid of room.bids) {
    const entry = counts.get(bid.member) || { all: 0, valid: 0 };
    entry.all++;
    if (!bid.reversed_at) entry.valid++;
    counts.set(bid.member, entry);
  }
  const members = room.pool.filter(
    (m) =>
      filter === "all" ||
      (filter === "online" && m.online) ||
      (filter === "offline" && !m.online) ||
      (filter === "bid" && counts.has(m.id)) ||
      (filter === "none" && !counts.has(m.id)),
  );
  return (
    <section className="panel roster">
      <div className="between sectionhead">
        <h2 className="row">
          <Users />
          {t("Members", "सदस्य")}
        </h2>
        <small>
          {room.pool.filter((m) => m.online).length}/{room.pool.length}{" "}
          {t("online", "ऑनलाइन")}
        </small>
      </div>
      {active && (
        <div className="remaining" role="status">
          <span>{t("Still bidding", "बोली लगा सकते हैं")}</span>
          <b>
            {room.remaining} / {room.pool.length}
          </b>
        </div>
      )}
      {host && (
        <div className="rosterFilter">
          <select
            aria-label={t("Filter members", "सदस्य छाँटें")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">
              {t("All members", "सभी सदस्य")} ({room.pool.length})
            </option>
            <option value="bid">
              {t("Placed a bid", "बोली लगाई")} ({counts.size})
            </option>
            <option value="none">
              {t("No bids", "बोली नहीं लगाई")} ({room.pool.length - counts.size})
            </option>
            <option value="online">
              {t("Online", "ऑनलाइन")} (
              {room.pool.filter((m) => m.online).length})
            </option>
            <option value="offline">
              {t("Offline", "ऑफ़लाइन")} (
              {room.pool.filter((m) => !m.online).length})
            </option>
          </select>
        </div>
      )}
      {!members.length && (
        <p className="empty">
          {t("No matching members.", "कोई सदस्य नहीं मिला।")}
        </p>
      )}
      {members.map((m) => (
        <div className="listrow" key={m.number}>
          <div className="memberSlot">
            <span className="number">#{m.number}</span>
            <span
              className={m.online ? "dot on" : "dot"}
              aria-label={
                m.online ? t("Online", "ऑनलाइन") : t("Offline", "ऑफ़लाइन")
              }
            />
          </div>
          <div className="grow">
            <b>
              {m.name}
              {m.id === room.me ? t(" (you)", " (आप)") : ""}
            </b>
            {host && (
              <>
                <small className={m.online ? "presence online" : "presence"}>
                  {m.online ? t("Online", "ऑनलाइन") : t("Offline", "ऑफ़लाइन")} ·{" "}
                  {counts.has(m.id)
                    ? counts.get(m.id).all +
                      (counts.get(m.id).all === 1
                        ? t(" bid", " बोली")
                        : t(" bids", " बोलियाँ"))
                    : t("No bids", "कोई बोली नहीं")}
                </small>
                {counts.has(m.id) &&
                  counts.get(m.id).valid < counts.get(m.id).all && (
                    <small>
                      {counts.get(m.id).all - counts.get(m.id).valid}{" "}
                      {t("reversed", "रद्द")}
                    </small>
                  )}
                <small>+91 {m.phone}</small>
              </>
            )}
            {m.checked_out && (
              <small className="outLabel">
                <CheckCheck />
                {t("Stopped bidding", "बोली रोकी")}
              </small>
            )}
          </div>
          {host && active && m.checked_out && (
            <ResumeButton
              key={m.revision}
              room={room}
              member={m}
              refresh={refresh}
              disabled={!enabled}
            />
          )}
          {host && active && !m.checked_out && (
            <div className="memberActions">
              <HostBidButton
                room={room}
                member={m}
                enabled={enabled}
                refresh={refresh}
              />
              <StopButton
                room={room}
                member={m}
                host
                disabled={!enabled}
                refresh={refresh}
              />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
