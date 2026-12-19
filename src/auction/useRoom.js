import { useState, useEffect, useRef, useCallback } from "react";
import { api, onOtherLogin } from "../api";
export function useRoom(token, host) {
  const [room, show] = useState(),
    [status, set] = useState("loading"),
    [epoch, retry] = useState(0);
  const [now, tick] = useState(0);
  const offset = useRef(0);
  const clock = useCallback(
    () => performance.now() / 1000 + offset.current,
    [],
  );
  const drawKey = room?.draw?.commitment;
  const connected = status === "online";
  useEffect(() => {
    if (!drawKey || !connected || room.expired) return;
    let cancelled = false;
    async function calibrate() {
      let best = Infinity;
      for (let i = 0; i < 3 && !cancelled; i++) {
        const begin = performance.now();
        try {
          const sample = await api("/api/clock");
          const finish = performance.now(),
            rtt = finish - begin;
          if (
            !cancelled &&
            rtt < best &&
            rtt < 1500 &&
            Number.isFinite(sample.now)
          ) {
            best = rtt;
            offset.current = sample.now - (begin + finish) / 2000;
          }
        } catch {
          return;
        } // Use the timestamp from the room snapshot if unavailable.
      }
    }
    calibrate();
    return () => {
      cancelled = true;
    };
  }, [drawKey, connected, epoch]);
  useEffect(() => {
    let stopped = false,
      ws,
      timeout,
      timer,
      syncedDraw;
    const suffix = token + "?host=" + host;
    function snap(data) {
      if (stopped) return;
      if (!data.draw || data.draw.commitment !== syncedDraw) {
        offset.current = data.now - performance.now() / 1000;
        syncedDraw = data.draw?.commitment;
      }
      tick(clock());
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
    timer = setInterval(() => tick(clock()), 125);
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
  return { room, status, now, clock, refresh: () => retry((n) => n + 1) };
}
