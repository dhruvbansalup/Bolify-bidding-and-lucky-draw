import { installSounds } from "./audio/engine";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { HostLogin } from "./accounts/Login";
import { Notice } from "./shared";
import { api, onOtherLogin, wsUrl } from "./api";
import { LanguageProvider, useText } from "./i18n";
import Host from "./Host";
import Room from "./Room";
import "./style.css";
import "./workspace.css";
import "./auction/history.css";

const uninstallSounds = installSounds();
if (import.meta.hot) import.meta.hot.dispose(uninstallSounds);

const invited = location.pathname.split("/b/")[1];
const routeNow = () => location.hash.slice(1) || "Auctions";
function App() {
  const [visit, nextVisit] = useState(0);
  const [home, set] = useState(null),
    [route, page] = useState(routeNow),
    [failed, fail] = useState(false),
    [ended, exit] = useState(false);
  const t = useText();
  async function refresh() {
    const state = await api("/api/home");
    set(state);
    fail(false);
    return state;
  }
  useEffect(() => {
    function stop() {
      exit(true);
      set(null);
    }
    window.addEventListener("bolify-replaced", stop);
    const change = () => {
      page(routeNow());
      refresh().catch(() => fail(true));
      window.scrollTo(0, 0);
    };
    if (!invited) {
      change();
      window.addEventListener("hashchange", change);
    }
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("bolify-replaced", stop);
    };
  }, []);
  useEffect(() => {
    if (!home?.host || ended) return;
    let closed = false,
      timer,
      ws;
    function connect() {
      ws = new WebSocket(wsUrl("/api/session"));
      ws.onclose = async (e) => {
        if (closed) return;
        if (e.code === 4403) return onOtherLogin();
        try {
          if (!(await api("/api/home")).host) return onOtherLogin();
        } catch {}
        if (!closed) timer = setTimeout(connect, 2000);
      };
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [home?.session, ended]);
  const go = (target) => {
    location.hash = target;
  };
  if (ended)
    return (
      <Notice title={t("You’ve been signed out", "आप साइन आउट हो गए हैं")}>
        <p>
          {t(
            "Your account or this browser was used for another sign-in.",
            "आपके खाते या इस ब्राउज़र से दोबारा साइन इन हुआ है।",
          )}
        </p>
        <button className="primary" onClick={() => location.reload()}>
          {t("Continue", "आगे बढ़ें")}
        </button>
      </Notice>
    );
  // Remount the member view without discarding the audio context unlocked on sign-in.
  if (invited)
    return (
      <Room
        key={visit}
        token={invited}
        onJoined={() => nextVisit((n) => n + 1)}
      />
    );
  if (failed)
    return (
      <Notice title={t("Unable to connect", "कनेक्शन नहीं हो पाया")}>
        <button className="primary" onClick={() => location.reload()}>
          {t("Try again", "फिर कोशिश करें")}
        </button>
      </Notice>
    );
  if (!home) return <Notice title={t("Opening Bolify…", "Bolify खुल रहा है…")} />;
  if (!home.host) return <HostLogin setup={home.setup} refresh={refresh} />;
  if (route.startsWith("room/"))
    return (
      <Room
        key={route}
        token={route.slice(5)}
        home={home}
        go={go}
        refreshHome={refresh}
      />
    );
  return (
    <Host
      home={home}
      refresh={refresh}
      tab={
        ["Members", "Groups", "History"].includes(route) ? route : "Auctions"
      }
      go={go}
      open={(token) => go("room/" + token)}
    />
  );
}
createRoot(document.getElementById("root")).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>,
);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
