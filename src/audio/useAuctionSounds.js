import { useEffect, useRef, useMemo } from "react";
import { sound } from "./engine";
import { auctionFrame, auctionCue, cueGroup } from "./auction";

export function useAuctionSounds(room, status, now) {
  const previous = useRef(null);
  const attendance = useRef(null);
  const online = useMemo(
    () =>
      room?.me === null && room.status === "ACTIVE" && status === "online"
        ? room.pool.filter((member) => member.online).length
        : null,
    [room, status],
  );
  // Only alert the host once the count settles. A brief refresh or switch
  // between tabs should not sound like a member leaving and rejoining.
  useEffect(() => {
    if (online === null || attendance.current === null || document.hidden) {
      attendance.current = online;
      return;
    }
    const baseline = attendance.current;
    if (online === baseline) return;
    const id = setTimeout(() => {
      if (attendance.current === baseline) {
        attendance.current = online;
        sound(online > baseline ? "arrive" : "leave", "live");
      }
    }, 1250);
    return () => clearTimeout(id);
  }, [online]);
  const frame = room && status === "online" ? auctionFrame(room, now) : null;
  useEffect(() => {
    const reset = () => {
      previous.current = null;
      attendance.current = null;
    };
    document.addEventListener("visibilitychange", reset);
    window.addEventListener("pageshow", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      window.removeEventListener("pageshow", reset);
    };
  }, []);
  useEffect(() => {
    const last = previous.current;
    if (document.hidden || !frame) {
      if (last && status === "gone" && last.phase !== "expired")
        sound("closed", "live");
      previous.current = null;
      return;
    }
    const cue = auctionCue(last, frame);
    previous.current = frame;
    if (cue) sound(cue, cueGroup(cue));
  }, [room, status, frame?.step, frame?.phase]);
}
