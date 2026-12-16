import type { ChartPayload } from '../types';

export function SvgChart({ chart }: { chart: ChartPayload }) {
  const items = chart.items.slice(0, 10);
  if (items.length === 0) return null;

  const width = 560;
  const height = 220;
  const padLeft = 48;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = items.map((d) => d.value);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(0, ...values);
  const range = maxVal - minVal || 1;

  const toY = (v: number) => padTop + plotH - ((v - minVal) / range) * plotH;
  const zeroY = toY(0);

  return (
    <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
      <div className="flex items-center justify-between gap-4 mb-2">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
          {chart.title}
        </h4>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {items.length} pts
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={chart.title}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padTop + plotH * t;
          const val = maxVal - range * t;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                {Math.abs(val) >= 1000 ? `${(val / 1000).toFixed(1)}k` : val.toFixed(val % 1 === 0 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {chart.type === 'bar' ? (
          items.map((item, idx) => {
            const slotW = plotW / items.length;
            const barW = Math.min(42, slotW * 0.62);
            const x = padLeft + idx * slotW + (slotW - barW) / 2;
            const yVal = toY(item.value);
            const barY = Math.min(yVal, zeroY);
            const barH = Math.max(2, Math.abs(zeroY - yVal));
            return (
              <g key={`${item.label}-${idx}`}>
                <rect
                  x={x}
                  y={barY}
                  width={barW}
                  height={barH}
                  rx={4}
                  className="fill-blue-600 dark:fill-blue-500"
                />
                <text
                  x={x + barW / 2}
                  y={height - 18}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                >
                  {item.label.length > 9 ? `${item.label.slice(0, 8)}…` : item.label}
                </text>
              </g>
            );
          })
        ) : (
          <>
            <polyline
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="stroke-blue-600 dark:stroke-blue-500"
              points={items
                .map((item, idx) => {
                  const x =
                    items.length === 1
                      ? padLeft + plotW / 2
                      : padLeft + (idx / (items.length - 1)) * plotW;
                  return `${x},${toY(item.value)}`;
                })
                .join(' ')}
            />
            {items.map((item, idx) => {
              const x =
                items.length === 1
                  ? padLeft + plotW / 2
                  : padLeft + (idx / (items.length - 1)) * plotW;
              const y = toY(item.value);
              return (
                <g key={`${item.label}-${idx}`}>
                  <circle cx={x} cy={y} r={4} className="fill-blue-600 dark:fill-blue-400" />
                  <text
                    x={x}
                    y={height - 18}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                  >
                    {item.label.length > 9 ? `${item.label.slice(0, 8)}…` : item.label}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>
    </div>
  );
}
