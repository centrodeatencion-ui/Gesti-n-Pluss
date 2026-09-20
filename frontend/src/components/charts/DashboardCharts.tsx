import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
  PieChart,
  Pie,
  LineChart,
  Line,
} from "recharts";
import type { DashboardAnalytics } from "../../api/types";
import { ChartCard, EmptyChartState } from "./ChartCard";
import { BRAND, CATEGORICAL, CHROME, PROJECT_STATUS_COLORS, PROJECT_STATUS_LABELS, SEMAPHORE_COLORS, VEHICLE_STATUS_COLORS } from "./palette";

const axisStyle = { fontSize: 11, fill: CHROME.mutedText };
const tooltipStyle = { fontSize: 12, borderRadius: 8, border: `1px solid ${CHROME.grid}` };

export function ProjectsByStatusChart({ data }: { data: DashboardAnalytics["projectsByStatus"] }) {
  const rows = data.filter((d) => d.count > 0).map((d) => ({ name: PROJECT_STATUS_LABELS[d.status] ?? d.status, status: d.status, count: d.count }));
  return (
    <ChartCard title="Proyectos por estado" height={Math.max(180, rows.length * 34)}>
      {rows.length === 0 ? (
        <EmptyChartState message="No hay proyectos registrados." />
      ) : (
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHROME.grid} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} width={90} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} proyecto(s)`, ""]} labelFormatter={() => ""} />
            <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={22}>
              {rows.map((r) => (
                <Cell key={r.status} fill={PROJECT_STATUS_COLORS[r.status] ?? CATEGORICAL.blue} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function SemaphoreDonutChart({ data }: { data: DashboardAnalytics["semaphoreDistribution"] }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <ChartCard title="Semáforo de proyectos activos" subtitle={`${total} proyecto(s) activo(s)`}>
      {total === 0 ? (
        <EmptyChartState message="No hay proyectos activos." />
      ) : (
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="count" nameKey="label" innerRadius={55} outerRadius={85} paddingAngle={2} strokeWidth={2} stroke="#fff">
              {data.map((d) => (
                <Cell key={d.color} fill={SEMAPHORE_COLORS[d.color]} />
              ))}
            </Pie>
            <Legend verticalAlign="bottom" height={28} iconType="circle" wrapperStyle={{ fontSize: 12, color: CHROME.secondaryText }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number, _n, entry: any) => [`${v} proyecto(s)`, entry?.payload?.label]} />
          </PieChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function ProgressByTypeChart({ data }: { data: DashboardAnalytics["progressByType"] }) {
  return (
    <ChartCard title="Avance promedio por tipo de proyecto" height={Math.max(180, data.length * 34)}>
      {data.length === 0 ? (
        <EmptyChartState message="No hay proyectos registrados." />
      ) : (
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHROME.grid} horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} />
            <YAxis type="category" dataKey="type" tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} width={120} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: number, _n, entry: any) => [`${v}% (${entry?.payload?.count} proyecto(s))`, "Avance promedio"]}
            />
            <Bar dataKey="avgProgress" fill={BRAND.main} radius={[0, 4, 4, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function ReportsTimelineChart({ data }: { data: DashboardAnalytics["reportsTimeline"] }) {
  const rows = data.map((d) => ({ ...d, label: new Date(d.date + "T00:00:00").toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit" }) }));
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <ChartCard title="Reportes diarios enviados" subtitle={`Últimos ${rows.length} días · ${total} en total`}>
      {total === 0 ? (
        <EmptyChartState message="Aún no se han enviado reportes en este periodo." />
      ) : (
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ left: -20, right: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHROME.grid} vertical={false} />
            <XAxis dataKey="label" tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} reporte(s)`, ""]} labelFormatter={(l) => `Día ${l}`} />
            <Line type="monotone" dataKey="count" stroke={BRAND.main} strokeWidth={2} dot={{ r: 3, fill: BRAND.main }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function TechnicianComplianceChart({ data }: { data: DashboardAnalytics["technicianPerformance"] }) {
  const rows = data.filter((d) => d.reportsCount > 0).map((d) => ({ name: d.name, "Avance promedio %": d.avgDailyProgress, "Reportes a tiempo %": d.onTimeRate }));
  return (
    <ChartCard title="Cumplimiento por técnico" subtitle="Avance promedio reportado vs. % de reportes entregados a tiempo" height={Math.max(200, rows.length * 34)}>
      {rows.length === 0 ? (
        <EmptyChartState message="Aún no hay reportes de técnicos para comparar." />
      ) : (
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHROME.grid} horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} width={130} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `${v}%`} />
            <Legend verticalAlign="top" height={24} iconType="circle" wrapperStyle={{ fontSize: 12, color: CHROME.secondaryText }} />
            <Bar dataKey="Avance promedio %" fill={CATEGORICAL.blue} radius={[0, 4, 4, 0]} maxBarSize={12} />
            <Bar dataKey="Reportes a tiempo %" fill={CATEGORICAL.aqua} radius={[0, 4, 4, 0]} maxBarSize={12} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function TechnicianRankingChart({ data }: { data: DashboardAnalytics["technicianPerformance"] }) {
  const rows = [...data]
    .filter((d) => d.monthPoints > 0)
    .sort((a, b) => b.monthPoints - a.monthPoints)
    .slice(0, 10)
    .map((d) => ({ name: d.name, points: d.monthPoints }));
  return (
    <ChartCard title="Ranking de técnicos — puntos del mes" height={Math.max(200, rows.length * 34)}>
      {rows.length === 0 ? (
        <EmptyChartState message="Aún no hay puntuaciones este mes." />
      ) : (
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHROME.grid} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={axisStyle} axisLine={{ stroke: CHROME.axis }} tickLine={false} width={130} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} pts`, "Puntos del mes"]} />
            <Bar dataKey="points" fill={BRAND.main} radius={[0, 4, 4, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

export function VehicleStatusChart({ data }: { data: DashboardAnalytics["vehicleUtilization"] }) {
  const total = data.byStatus.reduce((s, d) => s + d.count, 0);
  return (
    <ChartCard title="Estado de la flota vehicular" subtitle={`${data.assigned} asignado(s) · ${data.available} disponible(s)`}>
      {total === 0 ? (
        <EmptyChartState message="No hay vehículos registrados." />
      ) : (
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data.byStatus} dataKey="count" nameKey="label" innerRadius={55} outerRadius={85} paddingAngle={2} strokeWidth={2} stroke="#fff">
              {data.byStatus.map((d) => (
                <Cell key={d.status} fill={VEHICLE_STATUS_COLORS[d.status]} />
              ))}
            </Pie>
            <Legend verticalAlign="bottom" height={28} iconType="circle" wrapperStyle={{ fontSize: 12, color: CHROME.secondaryText }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: number, _n, entry: any) => [`${v} vehículo(s)`, entry?.payload?.label]} />
          </PieChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
