import { memo, useLayoutEffect, useRef } from "react";
import { useText } from "../i18n";
import { slotAt, wheelAngle } from "./wheel";
import "./wheel.css";

const colors = [
  "#cefa74",
  "#087054",
  "#ffe3a3",
  "#155844",
  "#87dfb9",
  "#07533e",
];
const point = (angle, radius) => [
  180 + radius * Math.sin((angle * Math.PI) / 180),
  180 - radius * Math.cos((angle * Math.PI) / 180),
];
const polar = (angle, radius) => point(angle, radius).join(" ");

const Disc = memo(function Disc({ count }) {
  const width = 360 / count;
  const interval = Math.ceil(count / 22);
  return (
    <svg className="wheelDisc" viewBox="0 0 360 360" aria-hidden="true">
      <circle
        cx="180"
        cy="180"
        r="168"
        fill="#073f32"
        stroke="#d6b165"
        strokeWidth="2"
      />
      {Array.from({ length: count }, (_, i) => {
        const angle = width * i;
        const fill =
          count % 2 === 1 && i === count - 1
            ? "#f6b859"
            : colors[i % colors.length];
        const ink =
          (count % 2 === 1 && i === count - 1) || i % 2 === 0
            ? "#06392d"
            : "#fffbe8";
        return (
          <g key={i} transform={"rotate(" + angle + " 180 180)"}>
            {count === 1 ? (
              <circle cx="180" cy="180" r="156" fill={fill} />
            ) : (
              <path
                d={
                  "M180 180 L" +
                  polar(-width / 2, 156) +
                  " A156 156 0 0 1 " +
                  polar(width / 2, 156) +
                  " Z"
                }
                fill={fill}
                stroke="#073f32"
                strokeWidth={count > 48 ? 0.35 : 1.1}
              />
            )}
            <path d="M180 26v7" stroke={ink} strokeWidth="2" opacity=".6" />
            {i % interval === 0 && (i === 0 || count - i >= interval) && (
              <text
                x="180"
                y="61"
                textAnchor="middle"
                fill={ink}
                fontWeight="800"
                fontSize={count > 22 ? 13 : count > 14 ? 17 : 23}
              >
                {i + 1}
              </text>
            )}
            {count <= 12 && (
              <path d="M180 71l3 5-3 5-3-5Z" fill={ink} opacity=".55" />
            )}
          </g>
        );
      })}
      <circle
        cx="180"
        cy="180"
        r="156"
        fill="none"
        stroke="#f8dc8a"
        strokeWidth="2"
      />
      {Array.from({ length: 36 }, (_, i) => {
        const [x, y] = point(i * 10, 162);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={i % 3 === 0 ? 2.5 : 1.4}
            fill="#ffe69b"
          />
        );
      })}
    </svg>
  );
});

export default function Wheel({
  count,
  start,
  stop,
  slot,
  clock,
  waiting,
  revealed,
  remaining,
}) {
  const t = useText();
  const stage = useRef(null);
  // Bring the shared countdown and spin back into view from a long roster.
  useLayoutEffect(() => {
    if (!revealed)
      stage.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [waiting, revealed]);
  const disc = useRef(null),
    readout = useRef(null);
  useLayoutEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let id;
    function paint() {
      const now = clock();
      const angle = wheelAngle(now, start, stop, slot, count);
      const reduced = motion.matches && now < stop;
      disc.current.style.transform = "rotate(" + (reduced ? 0 : angle) + "deg)";
      if (readout.current)
        readout.current.textContent = reduced
          ? "•••"
          : "#" + slotAt(angle, count);
      if (!waiting && now < stop && !reduced) id = requestAnimationFrame(paint);
    }
    const reset = () => {
      cancelAnimationFrame(id);
      paint();
    };
    reset();
    motion.addEventListener("change", reset);
    return () => {
      motion.removeEventListener("change", reset);
      cancelAnimationFrame(id);
    };
  }, [count, start, stop, slot, waiting, revealed, clock]);
  return (
    <div
      className="wheel"
      ref={stage}
      data-phase={waiting ? "waiting" : revealed ? "revealed" : "spinning"}
      data-start={start}
      data-slot={revealed ? slot : undefined}
    >
      <div ref={disc} className="wheelRotor">
        <Disc count={count} />
      </div>
      <div className="wheelHub">
        <small>
          {waiting
            ? t("Starts in", "शुरू होने में")
            : revealed
              ? t("Winner", "विजेता")
              : t("Drawing", "ड्रॉ जारी")}
        </small>
        {waiting ? (
          <b>
            {String(Math.floor(remaining / 60)).padStart(2, "0")}:
            {String(remaining % 60).padStart(2, "0")}
          </b>
        ) : revealed ? (
          <b key="winner">#{slot}</b>
        ) : (
          <b key="rotating" ref={readout} aria-hidden="true" />
        )}
      </div>
      <svg className="wheelPointer" viewBox="0 0 40 54" aria-hidden="true">
        <path
          d="M20 51 4 23C-2 -2 42 -2 36 23Z"
          fill="#ffbf52"
          stroke="#ffe6a0"
          strokeWidth="3"
        />
        <circle
          cx="20"
          cy="18"
          r="7"
          fill="#084739"
          stroke="#fff0b2"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
