import { sound } from "../audio/engine";
import React, { useState } from "react";
import { EyeOff, Gavel, Timer, Settings2 } from "lucide-react";
import { Modal, ErrorText, money, useTask } from "../shared";
import { api } from "../api";
import { useText } from "../i18n";
import { Picker, MemberForm } from "../accounts/Directory";

export function RuleInputs({ hidden = false, buffer = 0 }) {
  const t = useText();
  return (
    <div className="ruleInputs">
      <label className="between">
        <span>
          <b>{t("Hide bidder names", "बोली लगाने वालों के नाम छिपाएँ")}</b>
          <small>
            {t(
              "Members see numbers until bidding ends.",
              "बोली खत्म होने तक सदस्यों को केवल क्रमांक दिखेंगे।",
            )}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          name="hidden"
          defaultChecked={hidden}
        />
      </label>
      <label className="between">
        <span>
          <b>{t("Extra seconds per bid", "हर बोली पर अतिरिक्त सेकंड")}</b>
          <small>
            {t(
              "Add 0–600 seconds. Set 0 to turn off.",
              "0 से 600 सेकंड तक। बंद करने के लिए 0 रखें।",
            )}
          </small>
        </span>
        <input
          aria-label={t("Extra seconds per bid", "हर बोली पर अतिरिक्त सेकंड")}
          name="buffer"
          type="number"
          min="0"
          max="600"
          inputMode="numeric"
          required
          defaultValue={buffer}
        />
      </label>
    </div>
  );
}
export default function Create({ home, refresh, group, close, open }) {
  const t = useText(),
    { busy, run, error } = useTask();
  const [gid, setGroup] = useState(group?.id || ""),
    [pool, select] = useState(group?.members || home.members.map((m) => m.id)),
    [adding, add] = useState(false);
  const [value, setValue] = useState(100000),
    [min, setMin] = useState(5000);
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const room = await api("/api/rooms", {
        ...data,
        pool,
        group_id: gid || null,
        hidden: !!data.hidden,
      });
      sound("open", "live");
      open(room.token);
    });
  }
  function choose(e) {
    const g = home.groups.find((g) => g.id === Number(e.target.value));
    setGroup(g?.id || "");
    select(g ? g.members : home.members.map((m) => m.id));
  }
  return (
    <>
      <Modal title={t("New auction", "नई नीलामी")} close={close}>
        <form className="stack compact" onSubmit={submit}>
          <label>
            {t("Auction name", "नीलामी का नाम")}
            <input
              name="name"
              defaultValue={group?.name}
              required
              maxLength="72"
              placeholder={t("e.g. December auction", "जैसे दिसंबर नीलामी")}
            />
          </label>
          {!!home.groups.length && (
            <label>
              {t("Invite group", "समूह को आमंत्रित करें")}
              <select value={gid} onChange={choose} name="group">
                <option value="">
                  {t("Choose individual members", "सदस्य खुद चुनें")}
                </option>
                {home.groups.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.name} ({g.members.length})
                  </option>
                ))}
              </select>
            </label>
          )}
          {!gid && (
            <Picker
              members={home.members}
              selected={pool}
              select={select}
              add={() => add(true)}
            />
          )}
          <div className="fields">
            {[
              ["value", t("Total value", "कुल राशि"), value, setValue],
              ["minimum", t("Minimum bid", "न्यूनतम बोली"), min, setMin],
              ["step", t("Bid increment", "बढ़ोतरी"), 500],
            ].map(([key, label, amount, set]) => (
              <label key={key}>
                {label}
                <div className="currency">
                  <span>₹</span>
                  <input
                    type="number"
                    name={key}
                    min={key === "minimum" ? 0 : 1}
                    max="1000000000"
                    required
                    inputMode="numeric"
                    defaultValue={amount}
                    onChange={(e) => set?.(Number(e.target.value))}
                  />
                </div>
              </label>
            ))}
          </div>
          <div className="fields">
            <label>
              {t("Bidding time", "नीलामी का समय")}
              <select name="seconds" defaultValue="600">
                {[
                  [15, t("15 seconds · test", "15 सेकंड · परीक्षण")],
                  [60, t("1 minute", "1 मिनट")],
                  [300, t("5 minutes", "5 मिनट")],
                  [600, t("10 minutes", "10 मिनट")],
                  [900, t("15 minutes", "15 मिनट")],
                  [1800, t("30 minutes", "30 मिनट")],
                  [3600, t("1 hour", "1 घंटा")],
                  [86400, t("24 hours", "24 घंटे")],
                ].map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Show results for", "नतीजे दिखाएँ")}
              <select name="keep" defaultValue="30">
                {[5, 15, 30, 60, 1440].map((m) => (
                  <option key={m} value={m}>
                    {m < 60
                      ? m + t(" minutes", " मिनट")
                      : m === 60
                        ? t("1 hour", "1 घंटा")
                        : t("24 hours", "24 घंटे")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <RuleInputs />
          <small>
            {t(
              "No bids? A lucky draw pays ",
              "बोली न लगने पर लकी ड्रॉ का भुगतान ",
            )}
            <b>{money(Math.max(0, value - min))}</b>
          </small>
          <ErrorText text={error} />
          <button className="primary big" disabled={busy || !pool.length}>
            <Gavel />
            {t("Start auction", "नीलामी शुरू करें")}
          </button>
        </form>
      </Modal>
      {adding && (
        <MemberForm
          refresh={refresh}
          close={() => add(false)}
          onAdded={(id) => select([...pool, id])}
        />
      )}
    </>
  );
}
