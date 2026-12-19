import React, { useState, useEffect } from "react";
import {
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  Clock3,
  ChevronLeft,
} from "lucide-react";
import art from "../assets/gavel.jpg";
import { api, pathFor } from "../api";
import { Brand, Phone, ErrorText, useTask } from "../shared";
import { useText } from "../i18n";
import Preferences from "../audio/Preferences";
import { sound } from "../audio/engine";
export function Frame({ children }) {
  const t = useText();
  return (
    <main className="auth">
      <aside className="art">
        <img src={art} alt="" fetchPriority="high" />
        <Brand />
      </aside>
      <section className="formside">
        <Preferences />
        <div className="authform">{children}</div>
        <div className="secure">
          <LockKeyhole />
          {t("Private, invite-only bidding", "केवल आमंत्रित सदस्यों के लिए")}
        </div>
      </section>
    </main>
  );
}
export function HostLogin({ setup, refresh }) {
  const t = useText();
  const { busy, run, error } = useTask();
  const [show, toggle] = useState(false);
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      await api("/api/host", { ...fields, setup });
      if (location.hash === "#password-changed")
        history.replaceState({}, "", "/");
      await refresh();
      sound("saved");
    });
  }
  return (
    <Frame>
      <div className="eyebrow">
        <ShieldCheck />{" "}
        {setup ? t("Host setup", "संचालक खाता") : t("Host access", "संचालक प्रवेश")}
      </div>
      <h1>
        {setup
          ? t("Welcome to Bolify", "Bolify में आपका स्वागत है")
          : t("Welcome back", "फिर से स्वागत है")}
        <em>.</em>
      </h1>
      <p>
        {setup
          ? t(
              "Create your private host account to manage auctions and lucky draws.",
              "नीलामी और लकी ड्रॉ के लिए अपना निजी संचालक खाता बनाएँ।",
            )
          : t(
              "Sign in to manage your auctions, groups and members.",
              "अपनी नीलामी, समूह और सदस्य सँभालने के लिए साइन इन करें।",
            )}
      </p>
      {location.hash === "#password-changed" && (
        <p className="securityNotice" role="status">
          {t(
            "Password updated. Sign in with your new password.",
            "पासवर्ड बदल गया। नए पासवर्ड से साइन इन करें।",
          )}
        </p>
      )}
      <form onSubmit={submit} className="stack">
        {setup && (
          <label>
            {t("Your name", "आपका नाम")}
            <input
              name="name"
              placeholder={t("Enter your full name", "अपना पूरा नाम डालें")}
              maxLength="48"
              required
              autoComplete="name"
            />
          </label>
        )}
        <label>
          {setup
            ? t("Create a password", "पासवर्ड बनाएँ")
            : t("Password", "पासवर्ड")}
          <div className="password">
            <input
              name="password"
              placeholder={
                setup
                  ? t("At least 15 characters", "कम से कम 15 अक्षर")
                  : t("Enter your password", "पासवर्ड डालें")
              }
              type={show ? "text" : "password"}
              minLength={setup ? 15 : 8}
              maxLength="128"
              required
              autoComplete={setup ? "new-password" : "current-password"}
            />
            <button
              type="button"
              className="icon"
              aria-label={
                show
                  ? t("Hide password", "पासवर्ड छिपाएँ")
                  : t("Show password", "पासवर्ड दिखाएँ")
              }
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        <ErrorText text={error} />
        <button className="primary big" disabled={busy}>
          {setup
            ? t("Create host account", "संचालक खाता बनाएँ")
            : t("Sign in", "साइन इन करें")}
          <ArrowRight />
        </button>
      </form>
      <div className="hint">
        <strong>{t("Joining as a member?", "सदस्य के रूप में जुड़ रहे हैं?")}</strong>{" "}
        {t(
          "Open the invitation link your host shared with you.",
          "संचालक के भेजे हुए लिंक को खोलें।",
        )}
      </div>
    </Frame>
  );
}
export function Join({ token, onJoined }) {
  const t = useText();
  const [phone, setPhone] = useState(""),
    [pin, setPin] = useState(""),
    [wait, setWait] = useState(null);
  const { busy, run, error, err } = useTask();
  const path = pathFor(token);
  function login(ask) {
    if (phone.length !== 10) return err("Enter your 10-digit mobile number.");
    run(async () => {
      const out = await api(path + "/join", ask ? { phone } : { phone, pin });
      sound("saved");
      if (out.key) setWait(out);
      else onJoined();
    });
  }
  useEffect(() => {
    if (!wait) return;
    let active = true,
      t;
    async function check() {
      try {
        const r = await api(path + "/entry/" + wait.key + "/check", {});
        if (!active) return;
        if (r.status === "approved") {
          sound("saved");
          return onJoined();
        }
        if (r.status !== "pending") {
          setWait(null);
          return err("Request declined. Contact your host.");
        }
      } catch (e) {
        if (e.status === 410) {
          setWait(null);
          return err(e.message);
        }
      }
      if (active) t = setTimeout(check, 1200);
    }
    check();
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [wait]);
  return (
    <Frame>
      {wait ? (
        <>
          <div className="eyebrow">
            <Clock3 />
            {t("Waiting room", "प्रतीक्षा कक्ष")}
          </div>
          <h1>{t("Check with your host", "संचालक से पुष्टि करें")}</h1>
          <p>
            {t(
              "Share this code with your host to confirm your identity. This page opens automatically after approval.",
              "अपनी पहचान की पुष्टि के लिए संचालक को यह कोड बताएँ। अनुमति मिलते ही पेज खुल जाएगा।",
            )}
          </p>
          <div className="pin">{wait.code}</div>
          <button className="textbtn" onClick={() => setWait(null)}>
            <ChevronLeft />
            {t("Back to sign in", "साइन इन पर लौटें")}
          </button>
        </>
      ) : (
        <>
          <div className="eyebrow">
            <ShieldCheck />
            {t("Member access", "सदस्य प्रवेश")}
          </div>
          <h1>
            {t("Join your auction", "नीलामी में शामिल हों")}
            <em>.</em>
          </h1>
          <p>
            {t(
              "Use the mobile number and personal PIN registered with your host.",
              "संचालक के पास दर्ज मोबाइल नंबर और अपना पिन डालें।",
            )}
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              login(false);
            }}
          >
            <label>
              {t("Mobile number", "मोबाइल नंबर")}
              <Phone
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
              />
            </label>
            <label>
              {t("Personal PIN", "निजी पिन")}
              <input
                inputMode="numeric"
                autoComplete="current-password"
                type="password"
                value={pin}
                maxLength="4"
                pattern="[0-9]{4}"
                required
                placeholder={t("4-digit PIN", "4 अंकों का पिन")}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              />
            </label>
            <ErrorText text={error} />
            <button className="primary big" disabled={busy}>
              {t("Join auction", "नीलामी में जाएँ")}
              <ArrowRight />
            </button>
            <button
              className="textbtn"
              type="button"
              disabled={busy}
              onClick={() => login(true)}
            >
              {t("Forgot PIN? Ask the host", "पिन भूल गए? संचालक से पूछें")}
            </button>
          </form>
        </>
      )}
    </Frame>
  );
}
