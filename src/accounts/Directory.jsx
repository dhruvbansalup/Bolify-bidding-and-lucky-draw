import { sound } from "../audio/engine";
import React, { useState } from "react";
import {
  Pencil,
  Plus,
  Users,
  Trash2,
  Gavel,
  Search,
  ArrowRight,
  KeyRound,
} from "lucide-react";
import { api } from "../api";
import { useText } from "../i18n";
import {
  Modal,
  Avatar,
  CopyButton,
  Phone,
  useTask,
  ErrorText,
} from "../shared";

export function MemberForm({ member, refresh, close, onAdded }) {
  const t = useText(),
    { busy, run, error } = useTask();
  const [saved, save] = useState();
  function submit(e) {
    e.preventDefault();
    const values = member || Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const out = member
        ? await api("/api/members/" + member.id + "/reset", {})
        : await api("/api/members", values);
      save({ ...values, ...out });
      sound("saved");
      await refresh();
      onAdded?.(out.id);
    });
  }
  return (
    <Modal
      title={
        saved
          ? t("Personal PIN", "निजी पिन")
          : member
            ? t("Reset PIN", "पिन बदलें")
            : t("Add member", "सदस्य जोड़ें")
      }
      close={close}
    >
      {saved ? (
        <div className="stack">
          <div className="row">
            <Avatar name={saved.name} />
            <div>
              <b>{saved.name}</b>
              <small>+91 {saved.phone}</small>
            </div>
          </div>
          <div className="pin">{saved.pin}</div>
          <p>
            {t(
              "Copy this PIN now and share it privately. It will only be shown once.",
              "यह पिन सिर्फ़ एक बार दिखेगा। इसे अभी कॉपी करके सदस्य को निजी संदेश भेजें।",
            )}
          </p>
          <CopyButton
            value={t(
              "Your personal Bolify PIN is " + saved.pin + ". Keep it private.",
              "आपका निजी Bolify पिन " + saved.pin + " है। इसे गुप्त रखें।",
            )}
          >
            {t("Copy PIN message", "पिन संदेश कॉपी करें")}
          </CopyButton>
          <ErrorText text={error} />
          <button className="primary" disabled={busy} onClick={close}>
            {t("Done", "हो गया")}
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          {member ? (
            <p>
              {t(
                "Issue a new PIN for " +
                  member.name +
                  "? They will be signed out.",
                member.name + " के लिए नया पिन बनाएँ? वे साइन आउट हो जाएँगे।",
              )}
            </p>
          ) : (
            <>
              <label>
                {t("Full name", "पूरा नाम")}
                <input
                  required
                  name="name"
                  maxLength="48"
                  placeholder={t("Member name", "सदस्य का नाम")}
                />
              </label>
              <label>
                {t("Mobile number", "मोबाइल नंबर")}
                <Phone autoComplete="off" />
              </label>
              <p>
                {t(
                  "Bolify will generate a private four-digit PIN.",
                  "Bolify चार अंकों का निजी पिन बनाएगा।",
                )}
              </p>
            </>
          )}
          <ErrorText text={error} />
          <button className="primary" disabled={busy}>
            {member ? t("Reset PIN", "पिन बदलें") : t("Add member", "सदस्य जोड़ें")}
            <ArrowRight />
          </button>
        </form>
      )}
    </Modal>
  );
}
export function Picker({ members, selected, select, add }) {
  const t = useText(),
    [search, query] = useState("");
  const filtered = members.filter((m) =>
    (m.name + m.phone).toLowerCase().includes(search.toLowerCase()),
  );
  const all =
    filtered.length > 0 && filtered.every((m) => selected.includes(m.id));
  return (
    <div className="picker">
      <div className="between">
        <b>
          {t("Members", "सदस्य")} ({selected.length})
        </b>
        {!!members.length && (
          <button
            type="button"
            className="textbtn"
            onClick={() =>
              select(
                all
                  ? selected.filter((id) => !filtered.some((m) => m.id === id))
                  : [...new Set([...selected, ...filtered.map((m) => m.id)])],
              )
            }
          >
            {all ? t("Clear all", "सभी हटाएँ") : t("Select all", "सभी चुनें")}
          </button>
        )}
      </div>
      {members.length > 5 && (
        <input
          type="search"
          placeholder={t("Search members", "सदस्य खोजें")}
          value={search}
          onChange={(e) => query(e.target.value)}
        />
      )}
      <div className="selectlist">
        {filtered.map((m) => (
          <label key={m.id} className="row">
            <input
              type="checkbox"
              checked={selected.includes(m.id)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, m.id]
                    : selected.filter((i) => i !== m.id),
                )
              }
            />
            {m.name}
            <small>•••• {m.phone.slice(-4)}</small>
          </label>
        ))}
        {!filtered.length && (
          <p className="p-3">
            {t("No members to select.", "चयन के लिए कोई सदस्य नहीं।")}
          </p>
        )}
      </div>
      {add && (
        <button type="button" className="textbtn mt-1" onClick={add}>
          <Plus />
          {t("Register new member", "नया सदस्य दर्ज करें")}
        </button>
      )}
    </div>
  );
}
export function GroupForm({ group, home, refresh, close }) {
  const t = useText(),
    [members, select] = useState(group?.members || []),
    [adding, add] = useState(false),
    [deleting, remove] = useState(false);
  const { busy, run, error } = useTask();
  function submit(e) {
    e.preventDefault();
    const name = e.target.elements.name?.value;
    run(async () => {
      const prefix = "/api/groups" + (group ? "/" + group.id : "");
      await api(
        prefix + (deleting ? "/delete" : ""),
        deleting ? {} : { name, members },
      );
      sound(deleting ? "remove" : "saved");
      await refresh();
      close();
    });
  }
  return (
    <>
      <Modal
        title={
          deleting
            ? t("Delete group?", "समूह हटाएँ?")
            : group
              ? t("Edit group", "समूह बदलें")
              : t("New group", "नया समूह")
        }
        close={close}
      >
        <form className="stack" onSubmit={submit}>
          {deleting ? (
            <p>
              {t(
                "Remove " +
                  group.name +
                  "? Its members and existing auctions will stay available.",
                group.name + " को हटाएँ? इसके सदस्य और मौजूदा नीलामी बनी रहेंगी।",
              )}
            </p>
          ) : (
            <>
              <label>
                {t("Group name", "समूह का नाम")}
                <input
                  required
                  name="name"
                  maxLength="56"
                  defaultValue={group?.name}
                  placeholder={t("e.g. Sunday circle", "जैसे रविवार मंडली")}
                />
              </label>
              <Picker
                members={home.members}
                selected={members}
                select={select}
                add={() => add(true)}
              />
              {group && (
                <small>
                  {t(
                    "Changes apply to future auctions only.",
                    "बदलाव केवल आने वाली नीलामी पर लागू होंगे।",
                  )}
                </small>
              )}
            </>
          )}
          <ErrorText text={error} />
          <button
            className={"primary " + (deleting ? "red" : "")}
            disabled={busy || (!deleting && !members.length)}
          >
            {deleting
              ? t("Delete group", "समूह हटाएँ")
              : group
                ? t("Save changes", "बदलाव सहेजें")
                : t("Create group", "समूह बनाएँ")}
          </button>
          {group && !deleting && (
            <button
              type="button"
              className="textbtn danger"
              onClick={() => remove(true)}
            >
              <Trash2 />
              {t("Delete group", "समूह हटाएँ")}
            </button>
          )}
        </form>
      </Modal>
      {adding && (
        <MemberForm
          refresh={refresh}
          close={() => add(false)}
          onAdded={(id) => select([...members, id])}
        />
      )}
    </>
  );
}
export function Groups({ home, edit, start }) {
  const t = useText();
  if (!home.groups.length)
    return (
      <div className="panel blank">
        <Users />
        <h2>{t("Choose your group once", "एक बार समूह बनाएँ")}</h2>
        <p>
          {t(
            "Save a list of members and start your next auction with everyone selected.",
            "सदस्य सूची सहेजें। अगली नीलामी में सभी सदस्य अपने आप चुने जाएँगे।",
          )}
        </p>
        <button className="primary" onClick={() => edit(null)}>
          <Plus />
          {t("Create your first group", "अपना पहला समूह बनाएँ")}
        </button>
      </div>
    );
  return (
    <section className="panel">
      {home.groups.map((g) => {
        const people = home.members.filter((m) => g.members.includes(m.id));
        return (
          <div className="listrow groupRow" key={g.id}>
            <span className="symbol">
              <Users />
            </span>
            <div className="grow">
              <h3>{g.name}</h3>
              <small>
                {g.members.length} {t("members", "सदस्य")} ·{" "}
                {people
                  .slice(0, 3)
                  .map((m) => m.name)
                  .join(", ")}
                {people.length > 3 ? " +" + (people.length - 3) : ""}
              </small>
            </div>
            <div className="row">
              <button className="secondary" onClick={() => edit(g)}>
                <Pencil />
                {t("Edit", "बदलें")}
              </button>
              <button className="primary" onClick={() => start(g)}>
                <Gavel />
                {t("New auction", "नई नीलामी")}
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
export function Members({ members, reset }) {
  const t = useText(),
    [query, search] = useState("");
  const filtered = members.filter((m) =>
    (m.name + " " + m.phone).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="panel">
      <div className="search row">
        <Search />
        <input
          type="search"
          aria-label={t("Search members", "सदस्य खोजें")}
          placeholder={t(
            "Search by name or mobile number",
            "नाम या मोबाइल नंबर से खोजें",
          )}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {filtered.map((m) => (
        <div key={m.id} className="listrow">
          <Avatar name={m.name} />
          <div className="grow">
            <b>{m.name}</b>
            <small>+91 {m.phone}</small>
          </div>
          <button className="secondary" onClick={() => reset(m)}>
            <KeyRound />
            {t("Reset PIN", "पिन बदलें")}
          </button>
        </div>
      ))}
      {!filtered.length && (
        <div className="empty">
          {members.length
            ? t("No matching members.", "कोई सदस्य नहीं मिला।")
            : t(
                "Add a member to generate their PIN.",
                "पिन बनाने के लिए सदस्य जोड़ें।",
              )}
        </div>
      )}
    </section>
  );
}
