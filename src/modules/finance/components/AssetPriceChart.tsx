import React, { useEffect, useRef } from 'react';
import {
  CategoryScale,
  Chart,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
);

interface AssetPriceChartProps {
  ticker: string;
  points: number[];
  currentAge: number;
  positive: boolean;
  avgCostBasis?: number | null;
}

function formatAxisPrice(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (Math.abs(value) >= 1000) {
    const k = value / 1000;
    return `$${k >= 10 ? Math.round(k) : k.toFixed(1)}k`;
  }
  if (Math.abs(value) < 10) {
    return `$${value.toFixed(2)}`;
  }
  return `$${Math.round(value)}`;
}

function formatTooltipPrice(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (value < 1000) return `$${value.toFixed(2)}`;
  return `$${Math.round(value).toLocaleString()}`;
}

export const AssetPriceChart: React.FC<AssetPriceChartProps> = ({
  ticker,
  points,
  currentAge,
  positive,
  avgCostBasis = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const strokeColor = positive ? '#059669' : '#e11d48';
    const gradient = ctx.createLinearGradient(0, 0, 0, 150);
    gradient.addColorStop(
      0,
      positive ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)',
    );
    gradient.addColorStop(
      1,
      positive ? 'rgba(16, 185, 129, 0.02)' : 'rgba(244, 63, 94, 0.02)',
    );

    const safeAge = Math.max(0, Math.trunc(currentAge));
    const labels = points.map(
      (_, idx) => `Age ${Math.max(0, safeAge - (points.length - 1 - idx))}`,
    );

    const hasValidCostBasis =
      typeof avgCostBasis === 'number' &&
      Number.isFinite(avgCostBasis) &&
      avgCostBasis > 0;

    const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
      {
        label: ticker,
        data: points,
        borderColor: strokeColor,
        backgroundColor: gradient,
        borderWidth: 2.5,
        fill: true,
        tension: 0.25,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: '#ffffff',
        pointBorderColor: strokeColor,
        pointBorderWidth: 2,
      },
    ];

    if (hasValidCostBasis && avgCostBasis !== null) {
      datasets.push({
        label: 'Avg Cost',
        data: points.map(() => avgCostBasis),
        borderColor: '#475569',
        borderWidth: 1.5,
        borderDash: [5, 4],
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        tension: 0,
      });
    }

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#f8fafc',
            borderColor: '#334155',
            borderWidth: 1,
            padding: 8,
            displayColors: true,
            callbacks: {
              label: (context) => {
                const raw = context.parsed.y;
                if (raw === null || raw === undefined) return '';
                return ` ${context.dataset.label}: ${formatTooltipPrice(raw)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            border: {
              display: false,
            },
            ticks: {
              color: '#64748b',
              font: {
                size: 10,
                weight: 'bold',
              },
              maxRotation: 0,
            },
          },
          y: {
            position: 'right',
            border: {
              display: false,
              dash: [3, 3],
            },
            grid: {
              color: '#e2e8f0',
            },
            ticks: {
              color: '#475569',
              maxTicksLimit: 5,
              font: {
                size: 10,
                weight: 'bold',
                family: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              },
              callback: (tickValue) => formatAxisPrice(Number(tickValue)),
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [ticker, points, currentAge, positive, avgCostBasis]);

  return (
    <div className="rounded-xl border-2 border-slate-900 bg-white p-2 shadow-[1.5px_1.5px_0_#0f172a]">
      <div className="relative h-40 w-full">
        <canvas ref={canvasRef} aria-label={`${ticker} price history chart`} />
      </div>
      {typeof avgCostBasis === 'number' &&
        Number.isFinite(avgCostBasis) &&
        avgCostBasis > 0 && (
          <div className="mt-1 flex items-center justify-end gap-2 text-[10px] font-bold text-slate-500">
            <span className="inline-block w-4 border-t-2 border-dashed border-slate-600" />
            <span>Avg Cost: {formatTooltipPrice(avgCostBasis)}</span>
          </div>
        )}
    </div>
  );
};
