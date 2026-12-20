import { useEffect, useState } from 'react';
import type { ColumnInfo, DistributionResponse } from '../types';
import { api } from '../api/client';
import { PlotlyChart } from './PlotlyChart';

interface DistributionTabProps {
  sessionId: string;
  historyLen: number;
  columns: ColumnInfo[];
}

export function DistributionTab({ sessionId, historyLen, columns }: DistributionTabProps) {
  const [selectedCol, setSelectedCol] = useState<string>(columns[0]?.name ?? '');
  const [dist, setDist] = useState<DistributionResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (columns.length > 0 && !columns.some((c) => c.name === selectedCol)) {
      setSelectedCol(columns[0].name);
    }
  }, [columns, selectedCol]);

  useEffect(() => {
    if (!selectedCol) return;
    let cancelled = false;
    setLoading(true);
    api
      .getDistribution(sessionId, selectedCol)
      .then((res) => {
        if (!cancelled) setDist(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, historyLen, selectedCol]);

  return (
    <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Sütun Dağılımı & İstatistikler</h3>
          {dist?.sampled && (
            <p className="text-xs text-amber-300 mt-0.5">
              Büyük veri: {dist.sample_size.toLocaleString('tr-TR')} satır örneklenerek çizildi.
            </p>
          )}
        </div>
        <select
          value={selectedCol}
          onChange={(e) => setSelectedCol(e.target.value)}
          className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-200"
        >
          {columns.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name} ({c.kind})
            </option>
          ))}
        </select>
      </div>

      {loading && !dist ? (
        <div className="py-12 text-center text-xs text-slate-400">Yükleniyor...</div>
      ) : dist?.kind === 'numeric' ? (
        <div className="space-y-4">
          {dist.stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ['Ortalama', dist.stats.mean],
                ['Medyan', dist.stats.median],
                ['Std Sapma', dist.stats.std],
                ['Min / Max', `${dist.stats.min ?? '-'} / ${dist.stats.max ?? '-'}`],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2"
                >
                  <div className="text-[11px] text-slate-400">{label}</div>
                  <div className="text-xs font-mono font-semibold text-slate-100 mt-0.5">
                    {typeof val === 'number' ? val.toLocaleString('tr-TR') : val ?? '-'}
                  </div>
                </div>
              ))}
            </div>
          )}

          <PlotlyChart
            className="w-full h-72"
            data={[
              {
                type: 'bar',
                x: dist.histogram.edges.slice(0, -1).map((e, i) => {
                  const next = dist.histogram.edges[i + 1];
                  return `${Number(e).toFixed(1)}–${Number(next).toFixed(1)}`;
                }),
                y: dist.histogram.counts,
                marker: { color: '#6366f1' },
              },
            ]}
            layout={{
              margin: { t: 16, r: 20, b: 64, l: 48 },
              xaxis: { title: dist.column, tickangle: -30, gridcolor: '#1e293b' },
              yaxis: { title: 'Frekans', gridcolor: '#1e293b' },
            }}
          />

          {dist.boxplot_values.length > 0 && (
            <PlotlyChart
              className="w-full h-40"
              data={[
                {
                  type: 'box',
                  x: dist.boxplot_values,
                  name: dist.column,
                  marker: { color: '#38bdf8' },
                },
              ]}
              layout={{
                margin: { t: 8, r: 20, b: 36, l: 70 },
                xaxis: { gridcolor: '#1e293b' },
              }}
            />
          )}
        </div>
      ) : dist ? (
        <div className="space-y-3">
          <div className="text-xs text-slate-400">
            Benzersiz kategori sayısı: <span className="text-white font-semibold">{dist.unique_count}</span>
            {dist.other_count > 0 && ` · Diğer (${dist.other_count} kayıt grafikte gizli)`}
          </div>
          <PlotlyChart
            className="w-full h-80"
            data={[
              {
                type: 'bar',
                orientation: 'h',
                y: [...dist.categories].reverse().map((c) => c.label),
                x: [...dist.categories].reverse().map((c) => c.count),
                text: [...dist.categories].reverse().map((c) => `%${c.pct}`),
                textposition: 'auto',
                marker: { color: '#38bdf8' },
              },
            ]}
            layout={{
              margin: { t: 16, r: 24, b: 40, l: 130 },
              xaxis: { title: 'Kayıt Sayısı', gridcolor: '#1e293b' },
              yaxis: { automargin: true },
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
