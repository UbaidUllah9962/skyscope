import { useRef, useState, createContext, memo, useContext } from "react";
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  useXAxisScale,
  useYAxisScale,
  usePlotArea,
  ZIndexLayer,
} from "recharts";
import {
  day,
  time,
  flux,
  uncertainty,
  type Observation,
  type Pair,
} from "@/lib/compare";
import { axes } from "@/lib/axes";

type Props = {
  rows: Observation[];
  pair: Pair | null;
  pick: (row: Observation) => void;
  bars: boolean;
};
type Tip = { row: Observation; x: number; y: number };
type DotProps = { cx?: number; cy?: number; index: number };
const Highlight = createContext<{
  pair: Pair | null;
  active: Observation | null;
} | null>(null);
const ticks = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });
const tick = (n: number) => ticks.format(n).replace("-", "−");

function Markers({ bars, rows }: { bars: boolean; rows: Observation[] }) {
  const { pair, active } = useContext(Highlight)!;
  const x = useXAxisScale(),
    y = useYAxisScale(),
    plot = usePlotArea();
  if (!x || !y || !plot) return null;
  const gap =
    pair?.B &&
    Math.abs(x(pair.A.day)! - x(pair.B.day)!) < 37 &&
    Math.abs(y(pair.A.deltaNjy)! - y(pair.B.deltaNjy)!) < 59;
  return (
    <ZIndexLayer zIndex={700}>
      <g pointerEvents="none" aria-hidden="true">
        {bars &&
          rows.map((row) => {
            if (row.errorNjy === null) return null;
            const cx = x(row.day),
              lo = y(row.deltaNjy - row.errorNjy),
              hi = y(row.deltaNjy + row.errorNjy);
            return (
              <path
                key={row.id}
                d={`M${cx} ${lo}v0m-4 0h8m-4 0V${hi}m-4 0h8`}
                stroke="var(--dot)"
                strokeWidth="1.4"
                fill="none"
              />
            );
          })}
        {(["A", "B"] as const).map((slot) => {
          const p = pair?.[slot];
          if (!p) return null;
          const cx = x(p.day)!,
            cy = y(p.deltaNjy)!;
          const sign = slot === "A" ? -1 : 1;
          const offset = gap ? sign * 17 : 0;
          const lx = Math.min(
            Math.max(cx + offset, plot.x + 3 + (gap && slot === "B" ? 29 : 0)),
            plot.x + plot.width - 2 - (gap && slot === "A" ? 29 : 0),
          );
          const ly = cy + (cy - plot.y < 32 ? 38 : -38);
          return (
            <g key={slot} className={slot}>
              <path
                d={`M${cx} ${cy} L${lx} ${ly}`}
                stroke="var(--mark)"
                strokeWidth="1.3"
              />
              <circle
                cx={cx}
                cy={cy}
                r={6.3}
                fill="var(--mark)"
                stroke="#101528"
                strokeWidth="2"
              />
              <circle cx={lx} cy={ly} r="12" fill="var(--mark)" />
              <text
                x={lx}
                y={ly + 4.3}
                textAnchor="middle"
                fill="#0b1120"
                fontSize="13"
                fontWeight="750"
              >
                {slot}
              </text>
            </g>
          );
        })}
        {active && (
          <circle
            cx={x(active.day)}
            cy={y(active.deltaNjy)}
            r={8}
            fill="none"
            stroke="white"
            strokeWidth={2}
          />
        )}
      </g>
    </ZIndexLayer>
  );
}
function Dot({ cx, cy, index }: DotProps) {
  if (cx == null || cy == null) return <g />;
  return (
    <g className="dot" data-point={index}>
      <circle cx={cx} cy={cy} r={8} fill="transparent" />
      <circle
        className="point"
        cx={cx}
        cy={cy}
        r={4}
        fill="var(--dot)"
        stroke="var(--edge)"
        strokeWidth=".9"
      />
    </g>
  );
}

// Keep the SVG stable when the tooltip or pair changes. Only the overlay
// needs to subscribe to the highlighted points.
const Plot = memo(function Plot({
  rows,
  bars,
  compact,
  setCompact,
}: Pick<Props, "rows" | "bars"> & {
  compact: boolean;
  setCompact: (compact: boolean) => void;
}) {
  const { x, y, xticks, yticks } = axes(rows, bars, compact);
  return (
    <ResponsiveContainer
      width="100%"
      height="100%"
      minWidth={0}
      onResize={(w) => setCompact(w < 470)}
    >
      <ScatterChart
        accessibilityLayer={false}
        margin={{ top: 17, right: 18, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="#2b3147" strokeDasharray="3 4" syncWithTicks />
        <XAxis
          type="number"
          dataKey="day"
          domain={x}
          ticks={xticks}
          tickFormatter={tick}
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          tick={{ fill: "#adb6cf", fontSize: 12 }}
          height={35}
        />
        <YAxis
          type="number"
          dataKey="deltaNjy"
          domain={y}
          ticks={yticks}
          tickFormatter={(n) =>
            compact && Math.abs(n) >= 1000 ? tick(n / 1000) + "k" : tick(n)
          }
          tickLine={false}
          axisLine={false}
          width={compact ? 47 : 74}
          tick={{ fill: "#adb6cf", fontSize: 12 }}
          tickMargin={10}
        />
        <ReferenceLine
          y={0}
          strokeDasharray="6 5"
          stroke="#a5afc7"
          label={{
            value: "Reference",
            fill: "#c3cbe0",
            fontSize: 12,
            position: "insideTop",
            offset: 7,
          }}
        />
        <Scatter
          data={rows}
          shape={Dot}
          isAnimationActive={false}
          activeShape={false}
        />
        <Markers rows={rows} bars={bars} />
      </ScatterChart>
    </ResponsiveContainer>
  );
});
export default function LightCurve({ pair, rows, pick, bars }: Props) {
  const [tip, setTip] = useState<Tip | null>(null);
  const [compact, setCompact] = useState(false);
  const [cursor, setCursor] = useState(rows.length - 1);
  const host = useRef<HTMLDivElement>(null);
  const current = rows[cursor];
  function show(index: number) {
    const circle = host.current?.querySelector<SVGCircleElement>(
      '[data-point="' + index + '"] .point',
    );
    if (!circle) return;
    setTip({
      row: rows[index],
      x: circle.cx.baseVal.value,
      y: circle.cy.baseVal.value,
    });
  }
  function targetIndex(target: EventTarget) {
    const node = (target as Element).closest<SVGGElement>(".dot");
    return node ? Number(node.dataset.point) : null;
  }
  return (
    <div className="plot" data-band={rows[0].band}>
      <span className="ylabel">Brightness relative to reference (nJy)</span>
      <div
        ref={host}
        className="plot-inner"
        role="slider"
        tabIndex={0}
        aria-label="Brightness measurements. Use left and right arrows to move, Enter to select, or use the table below."
        aria-valuemin={1}
        aria-valuemax={rows.length}
        aria-valuenow={cursor + 1}
        aria-valuetext={`Day ${day(current.day)}, ${flux(current.deltaNjy)} nJy, ${uncertainty(current.errorNjy)}`}
        onFocus={() => show(cursor)}
        onBlur={() => setTip(null)}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse") return;
          const index = targetIndex(event.target);
          if (index === null) setTip(null);
          else if (tip?.row !== rows[index]) show(index);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setTip(null);
        }}
        onClick={(event) => {
          const index = targetIndex(event.target);
          if (index === null) {
            setTip(null);
            return;
          }
          setCursor(index);
          show(index);
          pick(rows[index]);
        }}
        onKeyDown={(event) => {
          const keys: Record<string, number> = {
            ArrowLeft: cursor - 1,
            ArrowDown: cursor - 1,
            ArrowRight: cursor + 1,
            ArrowUp: cursor + 1,
            Home: 0,
            End: rows.length - 1,
          };
          if (event.key === "Escape") setTip(null);
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            show(cursor);
            pick(current);
          }
          if (Object.hasOwn(keys, event.key)) {
            event.preventDefault();
            const index = Math.min(
              rows.length - 1,
              Math.max(0, keys[event.key]),
            );
            setCursor(index);
            show(index);
          }
        }}
      >
        <Highlight.Provider value={{ pair, active: tip?.row ?? null }}>
          <Plot
            rows={rows}
            bars={bars}
            compact={compact}
            setCompact={setCompact}
          />
        </Highlight.Provider>
        {tip && (
          <div
            role="tooltip"
            className="tip data-tip"
            style={{
              left: `clamp(0px, ${tip.x - 105}px, 100% - 210px)`,
              top: tip.y > 121 ? tip.y - 114 : tip.y + 16,
            }}
          >
            <strong>
              Day {day(tip.row.day)} · {tip.row.band} band
            </strong>
            <span>
              {flux(tip.row.deltaNjy)} nJy {uncertainty(tip.row.errorNjy)}
            </span>
            <span>{time(tip.row.mjdTai)} MJD (TAI)</span>
          </div>
        )}
      </div>
      <span className="xlabel">
        Days since first observation shown for this object
      </span>
    </div>
  );
}
