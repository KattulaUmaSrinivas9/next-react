import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChatMessage } from "../types";
import styles from "../chatbot.module.css";

type ChartMessageData = Extract<ChatMessage, { type: "chart" }>;
const COLORS = ["#2867d8", "#e57454", "#37a876", "#9b6bd3", "#d49b28", "#3197a6"];

function numericValue(value: string | number | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function inferChartType(xKey: string, data: ChartMessageData["data"]): "line" | "bar" {
  const distinctValues = new Set(data.map((row) => String(row[xKey] ?? ""))).size;
  const value = data[0]?.[xKey];
  const timeNamed = /(date|time|week|month|year|period)/i.test(xKey);
  const timeFormatted = typeof value === "string" && /^\d{4}[-/]\d{1,2}/.test(value);
  if ((timeNamed || timeFormatted) && distinctValues > 1) return "line";
  return "bar";
}

function resolveChartType(
  requestedType: ChartMessageData["chartType"],
  xKey: string,
  data: ChartMessageData["data"],
): "line" | "bar" | "pie" {
  if (requestedType === "pie") return "pie";
  if (requestedType === "line" || requestedType === "bar") return requestedType;
  return inferChartType(xKey, data);
}

export default function ChartMessage({ message }: { message: ChartMessageData }) {
  const { data, series, chartType } = useMemo(() => {
    if (message.seriesBy && message.valueKey) {
      const categoryLabels = [...new Set(
        message.data.map((row) => row[message.seriesBy!]).filter((value) => value !== undefined).map(String),
      )];
      const pointByX = new Map<string, Record<string, string | number>>();
      for (const row of message.data) {
        const xValue = row[message.xKey];
        const category = row[message.seriesBy];
        const value = numericValue(row[message.valueKey]);
        if (xValue === undefined || category === undefined || value === null) continue;
        const xId = String(xValue);
        const point = pointByX.get(xId) ?? { [message.xKey]: xValue };
        point[String(category)] = value;
        pointByX.set(xId, point);
      }
      const pivotedData = [...pointByX.values()];
      for (const point of pivotedData) {
        for (const category of categoryLabels) point[category] ??= 0;
      }
      return {
        data: pivotedData,
        series: categoryLabels.map((label, index) => ({ key: label, label, color: COLORS[index % COLORS.length] })),
        chartType: resolveChartType(message.chartType, message.xKey, pivotedData),
      };
    }

    const inferredSeries = message.series ?? Object.keys(message.data[0] ?? {})
      .filter((key) => key !== message.xKey && message.data.some((row) => numericValue(row[key]) !== null))
      .map((key, index) => ({ key, label: key, color: COLORS[index % COLORS.length] }));
    return {
      data: message.data,
      series: inferredSeries,
      chartType: resolveChartType(message.chartType, message.xKey, message.data),
    };
  }, [message]);

  const chart = chartType === "pie" ? (
    <PieChart>
      <Tooltip />
      <Legend />
      <Pie data={data} dataKey={series[0]?.key ?? "value"} nameKey={message.xKey} outerRadius="72%" label>
        {data.map((_, index) => <Cell key={index} fill={series[index % Math.max(series.length, 1)]?.color ?? COLORS[0]} />)}
      </Pie>
    </PieChart>
  ) : chartType === "line" ? (
    <LineChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
      <CartesianGrid strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey={message.xKey} tickLine={false} axisLine={false} />
      <YAxis tickLine={false} axisLine={false} />
      <Tooltip />
      <Legend />
      {series.map((item) => <Line key={item.key} type="monotone" dataKey={item.key} name={item.label} stroke={item.color} strokeWidth={2.5} dot={{ r: 3 }} />)}
    </LineChart>
  ) : (
    <BarChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
      <CartesianGrid strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey={message.xKey} tickLine={false} axisLine={false} />
      <YAxis tickLine={false} axisLine={false} />
      <Tooltip />
      <Legend />
      {series.map((item) => <Bar key={item.key} dataKey={item.key} name={item.label} fill={item.color} radius={[5, 5, 0, 0]} />)}
    </BarChart>
  );

  return (
    <section className={styles.chartCard} aria-label={message.title}>
      <div className={styles.dataHeading}>
        <h3>{message.title}</h3>
        <span className={styles.chartKind}>{chartType} chart</span>
      </div>
      <div className={styles.chartCanvas}>
        <ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer>
      </div>
    </section>
  );
}
