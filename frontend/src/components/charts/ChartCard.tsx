export function ChartCard({ title, subtitle, children, height = 260 }: { title: string; subtitle?: string; children: React.ReactNode; height?: number }) {
  return (
    <div className="card">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {subtitle && <p className="mb-2 text-xs text-slate-400">{subtitle}</p>}
      <div style={{ width: "100%", height }}>{children}</div>
    </div>
  );
}

export function EmptyChartState({ message }: { message: string }) {
  return <div className="grid h-full place-items-center text-sm text-slate-400">{message}</div>;
}
