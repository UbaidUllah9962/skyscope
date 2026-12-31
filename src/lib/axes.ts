import type { Observation } from "./compare";

// A small number of rounded tick positions without changing the observation times.
function step(span: number, count: number) {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return power * ([1, 2, 2.5, 4, 5, 10].find((s) => s * power >= raw) ?? 10);
}
type Extra = Pick<Observation, "day" | "deltaNjy" | "errorNjy">;
// Extra points share the chart without being alert readings. Both lists are in
// time order.
export function axes(
  rows: Observation[],
  bars: boolean,
  compact: boolean,
  extra: Extra[] = [],
) {
  let low = 0,
    high = 0;
  for (const row of [...rows, ...extra]) {
    const e = bars ? (row.errorNjy ?? 0) : 0;
    low = Math.min(low, row.deltaNjy - e);
    high = Math.max(high, row.deltaNjy + e);
  }
  if (low === high) {
    low = -1;
    high = 1;
  }
  const spread = high - low;
  const dy = step(spread, 6);
  const padding = spread * 0.085;
  const y = [low - padding, high + padding];
  const yticks: number[] = [];
  for (let k = Math.ceil(y[0] / dy); k <= Math.floor(y[1] / dy); k++)
    yticks.push(k * dy + 0); // Adding 0 turns -0 into 0.
  const ends = [rows[0], rows[rows.length - 1], extra[0], extra.at(-1)].flatMap(
    (row) => row?.day ?? [],
  );
  const first = Math.min(...ends),
    last = Math.max(...ends);
  const margin = (last - first) * 0.035;
  const x =
    last === first
      ? [first - 0.5, last + 0.5]
      : first < 0
        ? [first - margin, last + margin]
        : [0, last * 1.035];
  const dx = step(x[1] - x[0], compact ? 5 : 9);
  const xticks: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const tick = (Math.ceil(x[0] / dx) + i) * dx;
    if (tick > x[1]) break;
    xticks.push(tick);
  }
  return { x, y, xticks, yticks };
}
