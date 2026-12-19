import React, { useState, useEffect } from "react";
import {
  History,
  Gavel,
  Users,
  Plus,
  ChevronRight,
  UserPlus,
  BookUser,
  KeyRound,
  LogOut,
  ArrowRightLeft,
} from "lucide-react";
import art from "./assets/gavel.jpg";
import { api } from "./api";
import {
  money,
  Brand,
  Avatar,
  Modal,
  timeLeft,
  ErrorText,
  useTask,
} from "./shared";
import { Groups, Members, GroupForm, MemberForm } from "./accounts/Directory";
import PasswordForm from "./accounts/PasswordForm";
import Archive from "./auction/Archive";
import Create from "./auction/Create";
import { useText } from "./i18n";
import Preferences from "./audio/Preferences";

export function Top({ home, tab, go, name, switchUser }) {
  const [menu, open] = useState(false),
    t = useText(),
    { run, busy, error } = useTask();
  const tabs = [
    ["Auctions", Gavel, t("Auctions", "नीलामी")],
    ["Groups", Users, t("Groups", "समूह")],
    ["Members", BookUser, t("Members", "सदस्य")],
    ["History", History, t("History", "इतिहास")],
  ];
  return (
    <header>
      <div className="container top">
        <Brand />
        {home && (
          <nav>
            {tabs.map(([key, I, label]) => (
              <button
                key={key}
                className={tab === key ? "active" : ""}
                onClick={() => go(key)}
              >
                <I />
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="row account">
          <Preferences />
          <button
            className="profile"
            onClick={() => open(true)}
            aria-label={t("Account", "खाता")}
          >
            <Avatar name={name} />
            <span>
              {name}
              <small>{home ? t("Host", "संचालक") : t("Member", "सदस्य")}</small>
            </span>
          </button>
        </div>
        {menu === "password" && home && (
          <PasswordForm close={() => open(false)} />
        )}
        {menu === true && (
          <Modal title={t("Account", "खाता")} close={() => open(false)}>
            <div className="stack">
              <div className="row">
                <Avatar name={name} />
                {name}
              </div>
              {home && (
                <button className="secondary" onClick={() => open("password")}>
                  <KeyRound />
                  {t("Change password", "पासवर्ड बदलें")}
                </button>
              )}
              {switchUser && (
                <button
                  className="secondary"
                  onClick={() => {
                    open(false);
                    switchUser();
                  }}
                >
                  <ArrowRightLeft />
                  {t("Switch account", "खाता बदलें")}
                </button>
              )}
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("/api/logout?host=" + Boolean(home), {});
                    location.reload();
                  })
                }
              >
                <LogOut />
                {t("Sign out", "साइन आउट करें")}
              </button>
              <ErrorText text={error} />
            </div>
          </Modal>
        )}
      </div>
    </header>
  );
}
export default function Host({ home, refresh, tab, go, open }) {
  const t = useText(),
    { members, rooms, groups } = home;
  const [modal, set] = useState(null),
    [now, tick] = useState(home.now);
  const close = () => set(null);
  useEffect(() => {
    const start = Date.now();
    tick(home.now);
    const timer = setInterval(
      () => tick(home.now + (Date.now() - start) / 1000),
      1000,
    );
    const p = setInterval(() => refresh().catch(() => {}), 5000);
    return () => {
      clearInterval(timer);
      clearInterval(p);
    };
  }, [home.now]);
  const add = (member) => set({ kind: "member", member });
  const edit = (group) => set({ kind: "group", group });
  const start = (group) => set({ kind: "auction", group });
  const visible = rooms.filter((r) => r.expiry > now);
  const [title, description, action, callback] = {
    Auctions: [
      t("Auctions", "नीलामी"),
      t("Live rooms and recent results.", "चल रही नीलामी और हाल के नतीजे।"),
      t("New auction", "नई नीलामी"),
      () => start(null),
    ],
    History: [
      t("Auction history", "नीलामी का इतिहास"),
      t(
        "Review results, members and past bids, even after an invitation expires.",
        "लिंक बंद होने के बाद भी नतीजे, सदस्य और बोलियाँ देखें।",
      ),
    ],
    Members: [
      t("Members", "सदस्य"),
      t(
        "Manage mobile numbers and personal PINs.",
        "मोबाइल नंबर और निजी पिन सँभालें।",
      ),
      t("Add member", "सदस्य जोड़ें"),
      () => add(null),
    ],
    Groups: [
      t("Groups", "समूह"),
      t(
        "Save member lists for recurring auctions.",
        "अगली नीलामी के लिए सदस्य सूचियाँ सहेजें।",
      ),
      t("New group", "नया समूह"),
      () => edit(null),
    ],
  }[tab];
  return (
    <>
      <Top home={home} tab={tab} go={go} name={home.host} />
      <main className="container workspace">
        <div className="between pageHeading">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {action && (tab !== "Auctions" || visible.length > 0) && (
            <button className="primary" onClick={callback}>
              <Plus />
              {action}
            </button>
          )}
        </div>
        {tab === "History" ? (
          <Archive members={members} open={open} />
        ) : tab === "Members" ? (
          <Members members={members} reset={add} />
        ) : tab === "Groups" ? (
          <Groups home={home} edit={edit} start={start} />
        ) : (
          <>
            {!visible.length ? (
              <section className="starter">
                <div>
                  <div className="eyebrow">
                    <Gavel />
                    {t("Private auction", "निजी नीलामी")}
                  </div>
                  <h2>
                    {members.length
                      ? t("Start an auction", "नीलामी शुरू करें")
                      : t("Build your bidding group", "अपना समूह बनाएँ")}
                  </h2>
                  <p>
                    {members.length
                      ? t(
                          "Choose a group or select individual members. Share one private link when you’re ready.",
                          "एक समूह या कुछ सदस्य चुनें। तैयार होने पर एक निजी लिंक साझा करें।",
                        )
                      : t(
                          "Add members by name and mobile number. Each gets a personal PIN to join your auctions.",
                          "नाम और मोबाइल नंबर से सदस्य जोड़ें। हर सदस्य को अपना पिन मिलेगा।",
                        )}
                  </p>
                  <div className="row">
                    <button
                      className="lime"
                      onClick={() => (members.length ? start(null) : add(null))}
                    >
                      {members.length ? (
                        <>
                          <Plus />
                          {action}
                        </>
                      ) : (
                        <>
                          <UserPlus />
                          {t("Add first member", "पहला सदस्य जोड़ें")}
                        </>
                      )}
                    </button>
                    <button className="ghost" onClick={() => edit(null)}>
                      <Users />
                      {t("New group", "नया समूह")}
                    </button>
                  </div>
                </div>
                <img src={art} alt="" />
              </section>
            ) : (
              <section className="panel rooms">
                {visible.map((a) => (
                  <button
                    className="listrow"
                    key={a.token}
                    onClick={() => open(a.token)}
                  >
                    <span className="symbol">
                      <Gavel />
                    </span>
                    <div className="grow">
                      <b>{a.name}</b>
                      <small>
                        {money(a.value)} · {a.count} {t("invited", "आमंत्रित")}
                      </small>
                      {a.result && (
                        <small>
                          {t("Winner", "विजेता")} ·{" "}
                          {members.find((m) => m.id === a.result.winner)?.name}{" "}
                          · {money(a.result.payout)}
                        </small>
                      )}
                    </div>
                    <div className="state">
                      <span className={"badge " + a.status}>
                        {a.status === "ACTIVE"
                          ? t("Live", "जारी")
                          : a.status === "LUCKY_DRAW"
                            ? t("Lucky draw", "लकी ड्रॉ")
                            : t("Ended", "समाप्त")}
                      </span>
                      <small>
                        {a.status === "ACTIVE"
                          ? timeLeft(Math.max(0, Math.ceil(a.end - now)))
                          : t("Expires in ", "समाप्ति ") +
                            Math.ceil((a.expiry - now) / 60) +
                            t(" min", " मिनट")}
                      </small>
                    </div>
                    <ChevronRight />
                  </button>
                ))}
              </section>
            )}
            {!!groups.length && (
              <>
                <div className="between groupHeading">
                  <h2>{t("Start from a group", "समूह से शुरू करें")}</h2>
                  <button className="textbtn" onClick={() => go("Groups")}>
                    {t("Manage groups", "समूह सँभालें")}
                    <ChevronRight />
                  </button>
                </div>
                <Groups home={home} edit={edit} start={start} />
              </>
            )}
          </>
        )}
      </main>
      {modal?.kind === "auction" && (
        <Create
          home={home}
          refresh={refresh}
          group={modal.group}
          close={close}
          open={open}
        />
      )}
      {modal?.kind === "group" && (
        <GroupForm
          group={modal.group}
          home={home}
          refresh={refresh}
          close={close}
        />
      )}
      {modal?.kind === "member" && (
        <MemberForm member={modal.member} refresh={refresh} close={close} />
      )}
    </>
  );
}
