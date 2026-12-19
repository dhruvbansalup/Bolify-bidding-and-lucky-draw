import { useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCheck,
  DoorOpen,
  Eye,
  Gavel,
  Users,
} from "lucide-react";
import { api, pathFor } from "../api";
import { useText } from "../i18n";
import { ErrorText, Modal, money, useTask } from "../shared";
import "./participation.css";

function CheckoutButton({ room, member, host = false, disabled, refresh }) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const { busy, error, run, err } = useTask();
  const last = room.remaining === 1;
  const highest = room.bids.find((b) => !b.reversed_at);
  function submit() {
    run(async () => {
      await api(pathFor(room.token) + "/checkout", {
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
            ? t("Check out " + member.name, member.name + " की बोली रोकें")
            : t("Check out", "बोली रोकें")
        }
        disabled={disabled || busy}
        onClick={() => {
          err("");
          setOpen(true);
        }}
      >
        <DoorOpen />
        {t("Check out", "बोली रोकें")}
      </button>
      {open && (
        <Modal
          title={
            host
              ? t("Check out a member?", "सदस्य की बोली रोकें?")
              : t("Check out of bidding?", "बोली लगाना बंद करें?")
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
                    "This member can keep watching but cannot bid again in this auction.",
                    "यह सदस्य नीलामी देख सकेगा लेकिन इस नीलामी में फिर से बोली नहीं लगा सकेगा।",
                  )
                : t(
                    "You can keep watching, but you won’t be able to bid again in this auction.",
                    "आप नीलामी देख सकेंगे लेकिन इस नीलामी में फिर से बोली नहीं लगा सकेंगे।",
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
                        "This is the last checkout. The current highest valid bid will win immediately.",
                        "यह अंतिम सदस्य है। अभी सबसे ऊँची मान्य बोली जीत जाएगी।",
                      )
                    : t(
                        "This is the last checkout. The lucky draw will start immediately.",
                        "यह अंतिम सदस्य है। लकी ड्रॉ अभी शुरू हो जाएगा।",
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
                {t("Confirm checkout", "बोली रोकने की पुष्टि करें")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function BidPanel({ room, disabled, refresh }) {
  const t = useText();
  const { busy, error, run, err } = useTask();
  const [custom, edit] = useState("");
  const [review, ask] = useState(null);
  const pending = useRef(null);
  const mine = room.pool.find((m) => m.id === room.me);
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
        confirmed: true,
      };
    run(async () => {
      await api(pathFor(token) + "/bid", pending.current);
      pending.current = null;
      ask(null);
      edit("");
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
              ? t("The host checked you out", "संचालक ने आपकी बोली रोक दी है")
              : t("You’ve checked out", "आपने बोली लगाना बंद कर दिया है")}
          </h2>
          <p>
            {t(
              "You can follow the auction here. Your accepted bids still count.",
              "आप यहाँ नीलामी देख सकते हैं। आपकी मान्य बोलियाँ बनी रहेंगी।",
            )}
          </p>
        </div>
      </section>
    );
  return (
    <section className="panel inside bidbox">
      <div className="between bidHeading">
        <h2>{t("Place a bid", "बोली लगाएँ")}</h2>
        <CheckoutButton
          room={room}
          member={mine}
          disabled={blocked}
          refresh={refresh}
        />
      </div>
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
            <button className="secondary" disabled={blocked}>
              {t("Bid", "बोली लगाएँ")}
              <ArrowUpRight />
            </button>
          </form>
        </>
      )}
      {!review && <ErrorText text={error} />}
      {review && (
        <Modal
          title={t("Confirm your bid", "बोली की पुष्टि करें")}
          close={() => {
            if (!busy) ask(null);
          }}
        >
          <div className="stack">
            <div className="offerReview">
              <div className="row">
                <Gavel />
                {t("Your total bid", "आपकी कुल बोली")}
              </div>
              <strong>{money(review.amount)}</strong>
              <div className="between">
                <span>{t("If you win, you receive", "जीतने पर आपको मिलेंगे")}</span>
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
                {t(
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

export function Roster({ room, host, enabled, refresh }) {
  const t = useText();
  const active = room.status === "ACTIVE";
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
      {room.pool.map((m) => (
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
            {host && <small>+91 {m.phone}</small>}
            {m.checked_out && (
              <small className="outLabel">
                <CheckCheck />
                {t("Checked out", "बोली रोकी")}
              </small>
            )}
          </div>
          {host && active && !m.checked_out && (
            <CheckoutButton
              room={room}
              member={m}
              host
              disabled={!enabled}
              refresh={refresh}
            />
          )}
        </div>
      ))}
    </section>
  );
}
