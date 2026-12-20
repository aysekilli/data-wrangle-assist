import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PreviewResponse } from '../types';
import { api } from '../api/client';

interface PreviewTabProps {
  sessionId: string;
  historyLen: number;
}

export function PreviewTab({ sessionId, historyLen }: PreviewTabProps) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [sessionId, historyLen]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getPreview(sessionId, page, 50)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, historyLen, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total_rows / data.page_size)) : 1;

  return (
    <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">
          Veri Tablosu Önizleme{' '}
          {data && (
            <span className="text-xs font-normal text-slate-400">
              ({data.total_rows.toLocaleString('tr-TR')} satır)
            </span>
          )}
        </h3>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-slate-300">
            Sayfa {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-slate-950 text-slate-300 border-b border-slate-800">
            <tr>
              <th className="px-3 py-2 font-medium text-slate-500">#</th>
              {data?.columns.map((col) => (
                <th key={col} className="px-3 py-2 font-medium whitespace-nowrap">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data?.rows.map((row, idx) => (
              <tr key={idx} className="hover:bg-slate-800/40">
                <td className="px-3 py-1.5 text-slate-500 font-mono">
                  {(page - 1) * (data.page_size || 50) + idx + 1}
                </td>
                {data.columns.map((col) => {
                  const val = row[col];
                  return (
                    <td key={col} className="px-3 py-1.5 whitespace-nowrap text-slate-200">
                      {val === null || val === undefined ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-mono">
                          NULL
                        </span>
                      ) : (
                        String(val)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
