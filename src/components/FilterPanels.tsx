"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Range } from "@/lib/analysis";
import { axes } from "@/lib/axes";
import {
  day,
  flux,
  uncertainty,
  type Band,
  type groupPoints,
  type Observation,
  type Pair,
} from "@/lib/compare";

type Groups = ReturnType<typeof groupPoints>;
const left = 76,
  right = 12,
  top = 8,
  height = 88,
  gap = 14,
  bottom = 44;
const ticks = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const Dots = memo(function Dots({
  rows,
  x,
  y,
}: {
  rows: Observation[];
  x: (day: number) => number;
  y: (flux: number) => number;
}) {
  return rows.map((r) => (
    <circle
      key={r.id}
      cx={x(r.day)}
      cy={y(r.deltaNjy)}
      r={3.5}
      fill="var(--dot)"
      stroke="#111628"
      strokeWidth={1}
    />
  ));
});

// One small panel per filter. They share both axes, so heights compare fairly.
export default function FilterPanels({
  groups,
  band,
  pair,
  flagged,
  range,
  dayZero,
  onRange,
}: {
  groups: Groups;
  band: Band;
  pair: Pair;
  flagged: Observation[];
  range: Range;
  dayZero: number;
  onRange(range: Range): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState<Observation | null>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const all = useMemo(
    () => groups.flatMap((g) => g.rows).sort((a, b) => a.id - b.id),
    [groups],
  );
  const scale = useMemo(() => axes(all, false, width < 560), [all, width]);
  const plot = Math.max(1, width - left - right);
  const [x0, x1] = scale.x,
    [y0, y1] = scale.y;
  const x = useMemo(
    () => (day: number) => left + ((day - x0) / (x1 - x0)) * plot,
    [x0, x1, plot],
  );
  const lanes = useMemo(
    () =>
      groups.map((g, i) => {
        const start = top + i * (height + gap);
        return {
          ...g,
          start,
          y: (flux: number) =>
            start + height - ((flux - y0) / (y1 - y0)) * height,
        };
      }),
    [groups, y0, y1],
  );
  const end = top + groups.length * (height + gap) - gap;
  // Zero, plus the outermost ticks, is enough for a panel this small.
  const yticks = [
    ...new Set([
      ...scale.yticks.slice(0, 1).filter((t) => t < 0),
      0,
      ...scale.yticks.slice(-1).filter((t) => t > 0),
    ]),
  ];

  const inside = (px: number) => Math.min(left + plot, Math.max(left, px));
  const dayAt = (px: number) => x0 + ((inside(px) - left) / plot) * (x1 - x0);
  const at = (event: React.PointerEvent<SVGSVGElement>) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top] as const;
  };
  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const [px, py] = at(event);
    if (drag) return setDrag([drag[0], inside(px)]);
    let best: Observation | null = null,
      distance = 16;
    for (const lane of lanes) {
      if (py < lane.start - gap / 2 || py > lane.start + height + gap / 2)
        continue;
      for (const row of lane.rows) {
        const d = Math.hypot(x(row.day) - px, lane.y(row.deltaNjy) - py);
        if (d < distance) [best, distance] = [row, d];
      }
    }
    setNear(best);
  }
  function onPointerUp() {
    if (drag && Math.abs(drag[1] - drag[0]) > 5) {
      const [a, b] = drag.slice().sort((m, n) => m - n);
      // Two decimals, rounded outward to keep every reading in the drag.
      onRange({
        from: dayZero + Math.max(0, Math.floor(dayAt(a) * 100) / 100),
        to: dayZero + Math.ceil(dayAt(b) * 100) / 100,
      });
    }
    setDrag(null);
  }
  const edges = drag
    ? drag.slice().sort((m, n) => m - n)
    : [
        range.from === null ? left : inside(x(range.from - dayZero)),
        range.to === null ? left + plot : inside(x(range.to - dayZero)),
      ];
  const nearLane = near && lanes.find((l) => l.band === near.band)!;

  return (
    <div ref={box} className="lanes">
      {width > 0 && (
        <svg
          width={width}
          height={end + bottom}
          role="img"
          aria-label={`Difference flux over time in ${groups.map((g) => g.band).join(", ")}. The measurements table lists the same readings.`}
          onPointerDown={(event) => {
            const [px] = at(event);
            if (event.button || px < left) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setNear(null);
            setDrag([inside(px), inside(px)]);
          }}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(null)}
          onPointerLeave={() => setNear(null)}
        >
          {lanes.map((lane) => (
            <g key={lane.band} className="lane" data-band={lane.band}>
              <rect
                x={left}
                y={lane.start}
                width={plot}
                height={height}
                rx={6}
                fill={lane.band === band ? "#1a2038" : "#141a2e"}
              />
              <circle cx={7} cy={lane.start + 10} r={4} fill="var(--dot)" />
              <text x={17} y={lane.start + 15} className="lane-name">
                {lane.band}
              </text>
              {yticks.map((t) => (
                <g key={t}>
                  <line
                    x1={left}
                    x2={left + plot}
                    y1={lane.y(t)}
                    y2={lane.y(t)}
                    stroke={t ? "#2b334d" : "#8a93b0"}
                    strokeDasharray={t ? undefined : "4 4"}
                  />
                  <text x={left - 7} y={lane.y(t) + 4} textAnchor="end">
                    {ticks.format(t).replace("-", "−")}
                  </text>
                </g>
              ))}
              <Dots rows={lane.rows} x={x} y={lane.y} />
              {lane.band === band &&
                flagged.map((r) => (
                  <circle
                    key={r.id}
                    cx={x(r.day)}
                    cy={lane.y(r.deltaNjy)}
                    r={7}
                    fill="none"
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                ))}
              {lane.band === band &&
                (["A", "B"] as const).map((slot) => {
                  const row = pair[slot];
                  if (!row) return null;
                  const cx = x(row.day),
                    cy = lane.y(row.deltaNjy);
                  const up = cy - lane.start > 26;
                  return (
                    <g key={slot} className={slot}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={5.5}
                        fill="var(--mark)"
                        stroke="#111628"
                        strokeWidth={2}
                      />
                      <text
                        x={cx}
                        y={cy + (up ? -11 : 21)}
                        textAnchor={slot === "A" ? "end" : "start"}
                        className="lane-slot"
                      >
                        {slot}
                      </text>
                    </g>
                  );
                })}
            </g>
          ))}
          {/* Fade what the chosen days leave out. */}
          <rect
            x={left}
            y={top}
            width={Math.max(0, edges[0] - left)}
            height={end - top}
            className="lane-shade"
          />
          <rect
            x={edges[1]}
            y={top}
            width={Math.max(0, left + plot - edges[1])}
            height={end - top}
            className="lane-shade"
          />
          {scale.xticks.map((t) => (
            <text key={t} x={x(t)} y={end + 18} textAnchor="middle">
              {t}
            </text>
          ))}
          <text x={left + plot / 2} y={end + 38} textAnchor="middle">
            Days since first observation
          </text>
          {near && (
            <circle
              cx={x(near.day)}
              cy={nearLane!.y(near.deltaNjy)}
              r={7}
              fill="none"
              stroke="#fff"
              strokeWidth={2}
            />
          )}
        </svg>
      )}
      {near && (
        <div
          className="data-tip lane-tip"
          style={{
            left: Math.min(
              Math.max(x(near.day), 100),
              Math.max(100, width - 100),
            ),
            top: nearLane!.y(near.deltaNjy),
          }}
        >
          <strong>
            {near.band} · Day {day(near.day)}
          </strong>
          <div>
            {flux(near.deltaNjy)} nJy {uncertainty(near.errorNjy)}
          </div>
        </div>
      )}
    </div>
  );
}
