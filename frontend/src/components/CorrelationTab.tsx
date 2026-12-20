import { useEffect, useState } from 'react';
import type { CorrelationResponse } from '../types';
import { api } from '../api/client';
import { PlotlyChart } from './PlotlyChart';

interface CorrelationTabProps {
  sessionId: string;
  historyLen: number;
}

export function CorrelationTab({ sessionId, historyLen }: CorrelationTabProps) {
  const [method, setMethod] = useState<'pearson' | 'spearman'>('pearson');
  const [data, setData] = useState<CorrelationResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getCorrelation(sessionId, method)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, historyLen, method]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Korelasyon Matrisi</h3>
            {data?.sampled && (
              <p className="text-xs text-amber-300 mt-0.5">
                Büyük veri: {data.sample_size.toLocaleString('tr-TR')} satır örneklenerek hesaplandı.
              </p>
            )}
          </div>
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5">
            {(['pearson', 'spearman'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  method === m ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <div className="py-12 text-center text-xs text-slate-400">Hesaplanıyor...</div>
        ) : !data || data.columns.length < 2 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Korelasyon matrisi için en az 2 sayısal sütun gerekiyor.
          </div>
        ) : (
          <PlotlyChart
            className="w-full h-96"
            data={[
              {
                type: 'heatmap',
                z: data.matrix,
                x: data.columns,
                y: data.columns,
                zmin: -1,
                zmax: 1,
                colorscale: 'RdBu',
                reversescale: true,
                text: data.matrix.map((row) =>
                  row.map((v) => (v === null ? '' : v.toFixed(2)))
                ),
                texttemplate: '%{text}',
                hoverongaps: false,
              },
            ]}
            layout={{
              margin: { t: 20, r: 20, b: 80, l: 100 },
              yaxis: { autorange: 'reversed', automargin: true },
              xaxis: { automargin: true },
            }}
          />
        )}
      </div>

      {data && data.top_pairs.length > 0 && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
          <h4 className="text-sm font-semibold text-white mb-3">En Yüksek Korelasyonlu Çiftler</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.top_pairs.map((p) => {
              const strong = Math.abs(p.value) >= 0.7;
              return (
                <div
                  key={`${p.col_a}-${p.col_b}`}
                  className="flex items-center justify-between rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs"
                >
                  <span className="text-slate-200 truncate">
                    {p.col_a} <span className="text-slate-500">↔</span> {p.col_b}
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      strong ? 'text-indigo-300' : 'text-slate-300'
                    }`}
                  >
                    {p.value.toFixed(3)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
