"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { formatNaira, formatNumber } from "@/lib/format";

export type ChartSeries = {
  key: string;
  name: string;
  color: string;
  points: { date: string; value: number }[];
};

type ValueFormat = "number" | "naira";

const AXIS = { fontSize: 11, fill: "var(--text-3)" };

function shortDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

const axisCompact = new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 });

function fmt(value: number, format: ValueFormat, compact = false) {
  // Axis ticks always use the short form so a scale never mixes "9,500" with "19K".
  if (compact) return `${format === "naira" ? "₦" : ""}${axisCompact.format(value)}`;
  return format === "naira" ? formatNaira(value) : formatNumber(value);
}

/** Merge per-series daily points into recharts rows: { date, [seriesKey]: value }. */
function toRows(series: ChartSeries[]) {
  const rows = new Map<string, Record<string, number | string>>();
  for (const s of series) {
    for (const p of s.points) {
      const row = rows.get(p.date) ?? { date: p.date };
      row[s.key] = p.value;
      rows.set(p.date, row);
    }
  }
  return [...rows.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export function Legend({ series }: { series: Pick<ChartSeries, "key" | "name" | "color">[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  format,
  series,
  showTotal,
}: TooltipContentProps<number, string> & { format: ValueFormat; series: ChartSeries[]; showTotal: boolean }) {
  if (!active || !payload?.length) return null;
  const byKey = new Map(payload.map((p) => [String(p.dataKey), Number(p.value ?? 0)]));
  const total = [...byKey.values()].reduce((a, b) => a + b, 0);
  return (
    <div className="min-w-40 rounded-md border border-border bg-surface px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-text">{shortDate(String(label))}</div>
      {series
        .filter((s) => byKey.has(s.key))
        .map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-4 text-text-2">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.name}
            </span>
            <span className="tabular text-text">{fmt(byKey.get(s.key)!, format)}</span>
          </div>
        ))}
      {showTotal && series.length > 1 && (
        <div className="mt-1 flex justify-between gap-4 border-t border-border pt-1 font-medium">
          <span>Total</span>
          <span className="tabular">{fmt(total, format)}</span>
        </div>
      )}
    </div>
  );
}

/** Daily bars, stacked when there is more than one series. */
export function DailyBarChart({
  series,
  format = "number",
  height = 240,
}: {
  series: ChartSeries[];
  format?: ValueFormat;
  height?: number;
}) {
  const rows = toRows(series);
  const top = series.length - 1;
  return (
    <div className="space-y-3">
      <Legend series={series} />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tickFormatter={(v: number) => fmt(v, format, true)}
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={format === "naira" ? 56 : 40}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={(props) => (
                <ChartTooltip {...(props as TooltipContentProps<number, string>)} format={format} series={series} showTotal />
              )}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stackId="a"
                fill={s.color}
                stroke="var(--surface)"
                strokeWidth={1}
                radius={i === top ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** One line per series; used for the daily snapshot history. */
export function TrendLineChart({
  series,
  format = "number",
  height = 240,
}: {
  series: ChartSeries[];
  format?: ValueFormat;
  height?: number;
}) {
  const rows = toRows(series);
  return (
    <div className="space-y-3">
      <Legend series={series} />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tickFormatter={(v: number) => fmt(v, format, true)} tick={AXIS} tickLine={false} axisLine={false} width={48} />
            <Tooltip
              cursor={{ stroke: "var(--text-3)", strokeDasharray: "3 3" }}
              content={(props) => (
                <ChartTooltip {...(props as TooltipContentProps<number, string>)} format={format} series={series} showTotal={false} />
              )}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Tiny trend line for project cards. Decorative: the card shows the number in text. */
export function Sparkline({ points, color }: { points: { date: string; value: number }[]; color: string }) {
  return (
    <div className="h-10 w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }} barCategoryGap={1}>
          <Bar dataKey="value" fill={color} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
