import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Copy,
  Check,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  Clock3,
  ChevronLeft,
} from "lucide-react";
import { sound } from "./audio/engine";
import { LanguageButton, useText, errorText } from "./i18n";

export const money = (n) => "₹" + Number(n).toLocaleString("en-IN");
export const clock = (t) =>
  new Date(t * 1000).toLocaleTimeString(
    document.documentElement.lang === "hi" ? "hi-IN" : "en-IN",
    { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  );
export const timeLeft = (secs) =>
  [Math.floor(secs / 3600), Math.floor((secs % 3600) / 60), secs % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
export const initials = (name) =>
  String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
export function Avatar({ name }) {
  return (
    <span className={"avatar tone" + (String(name).charCodeAt(0) % 5)}>
      {initials(name)}
    </span>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" width="39" height="39" alt="" />
      Bolify
    </div>
  );
}
export function useTask() {
  const [busy, set] = useState(false),
    [error, err] = useState("");
  async function run(fn) {
    if (busy) return;
    set(true);
    err("");
    try {
      await fn();
    } catch (e) {
      err(e.status ? e.message : "Connection interrupted. Please try again.");
    } finally {
      set(false);
    }
  }
  return { busy, run, error, err };
}
export function ErrorText({ text }) {
  useEffect(() => {
    if (text) sound("error");
  }, [text]);
  const t = useText();
  return text ? (
    <div role="alert" className="error">
      {errorText(text, t)}
    </div>
  ) : null;
}
export function Modal({ title, close, children }) {
  const ref = useRef(),
    t = useText();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={() => {
        sound("tap");
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          sound("tap");
          close();
        }
      }}
    >
      <section className="modal">
        <div className="between mb-5">
          <h2>{title}</h2>
          <button
            className="icon"
            aria-label={t("Close", "बंद करें")}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function CopyButton({ value, children, cls = "secondary" }) {
  const t = useText();
  const [ok, set] = useState(false),
    [fallback, show] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      sound("copy");
      set(true);
      setTimeout(() => set(false), 2000);
    } catch {
      show(true);
    }
  }
  return (
    <>
      <button type="button" className={cls} onClick={copy}>
        {ok ? (
          <>
            <Check />
            {t("Copied", "कॉपी हुआ")}
          </>
        ) : (
          <>
            <Copy />
            {children}
          </>
        )}
      </button>
      {fallback && (
        <Modal
          title={t("Select and copy", "चुनें और कॉपी करें")}
          close={() => show(false)}
        >
          <textarea
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            value={value}
          />
        </Modal>
      )}
    </>
  );
}
export function Phone(props) {
  const t = useText();
  return (
    <span className="phone">
      <span>+91</span>
      <input
        name="phone"
        inputMode="tel"
        placeholder={t("10-digit number", "10 अंकों का नंबर")}
        maxLength="10"
        pattern="[0-9]{10}"
        required
        autoComplete="tel-national"
        {...props}
      />
    </span>
  );
}
export function Notice({ title, children }) {
  return (
    <div className="notice">
      <Brand />
      <LanguageButton />
      <h2>{title}</h2>
      {children}
    </div>
  );
}
