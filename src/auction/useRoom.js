import { useState, useEffect } from "react";
import { api, onOtherLogin } from "../api";
export function useRoom(token, host) {
  const [room, show] = useState(),
    [status, set] = useState("loading"),
    [epoch, retry] = useState(0);
  const [now, tick] = useState(0);
  useEffect(() => {
    let stopped = false,
      ws,
      timeout,
      timer,
      offset = 0;
    const suffix = token + "?host=" + host;
    function snap(data) {
      if (stopped) return;
      offset = data.now - Date.now() / 1000;
      tick(data.now);
      show(data);
      set("online");
    }
    function reconnect() {
      if (stopped) return;
      set("offline");
      clearTimeout(timeout);
      timeout = setTimeout(start, 1500);
    }
    async function start() {
      try {
        const data = await api("/api/rooms/" + suffix);
        if (stopped) return;
        snap(data);
        ws = new WebSocket(
          (location.protocol === "https:" ? "wss://" : "ws://") +
            location.host +
            "/api/live/" +
            suffix,
        );
        ws.onmessage = (e) => {
          const incoming = JSON.parse(e.data);
          if (incoming.session !== data.session) return onOtherLogin();
          snap(incoming);
        };
        ws.onclose = (e) => {
          if (stopped) return;
          if (e.code === 4410) {
            show(null);
            set("gone");
          } else if (e.code === 4403) {
            show(null);
            onOtherLogin();
          } else reconnect();
        };
      } catch (e) {
        if (stopped) return;
        if ([401, 403, 410].includes(e.status)) {
          show(null);
          set(e.status === 410 ? "gone" : "login");
        } else reconnect();
      }
    }
    function resume() {
      if (!document.hidden) {
        // Treat the next fetch as a fresh baseline, just like a socket reconnect.
        set((current) => (current === "online" ? "syncing" : current));
        retry((n) => n + 1);
      }
    }
    function hide() {
      if (document.hidden) document.documentElement.classList.add("hiddenRoom");
      else resume();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pageshow", resume);
    timer = setInterval(() => tick(Date.now() / 1000 + offset), 125);
    start();
    return () => {
      stopped = true;
      ws?.close();
      clearTimeout(timeout);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pageshow", resume);
    };
  }, [token, epoch, host]);
  useEffect(() => {
    if (!document.hidden)
      document.documentElement.classList.remove("hiddenRoom");
  }, [room, status, epoch]);
  return { room, status, now, refresh: () => retry((n) => n + 1) };
}
