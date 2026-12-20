import { useState } from 'react';
import { Check, Copy, Download, History, RotateCcw, Undo2 } from 'lucide-react';
import type { StepRecord } from '../types';
import { api } from '../api/client';

interface RightPanelProps {
  sessionId: string;
  history: StepRecord[];
  fullCode: string;
  busy: boolean;
  onUndo: () => Promise<void>;
  onReset: () => Promise<void>;
}

export function RightPanel({
  sessionId,
  history,
  fullCode,
  busy,
  onUndo,
  onReset,
}: RightPanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(fullCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside className="flex flex-col gap-4">
      {/* Pipeline History */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <History className="w-4 h-4 text-indigo-400" />
            İşlem Geçmişi ({history.length})
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy || history.length === 0}
              onClick={() => void onUndo()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 cursor-pointer"
              title="Son adımı geri al"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Geri Al
            </button>
            <button
              type="button"
              disabled={busy || history.length === 0}
              onClick={() => void onReset()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-900/50 disabled:opacity-40 text-xs text-slate-200 cursor-pointer"
              title="Tüm adımları sıfırla"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Sıfırla
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Henüz temizlik adımı uygulanmadı. Soldan bir işlem seçtiğinde adımlar burada birikir.
          </p>
        ) : (
          <ol className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {history.map((rec) => (
              <li
                key={rec.index}
                className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-indigo-300">
                    {rec.index}. {rec.step.op}
                  </span>
                </div>
                <div className="text-slate-300 mt-0.5">{rec.summary}</div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Live Python Code */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Canlı Python (pandas)</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Kopyalandı
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Kopyala
                </>
              )}
            </button>
            <a
              href={api.codeDownloadUrl(sessionId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs text-white"
            >
              <Download className="w-3.5 h-3.5" />
              .py
            </a>
          </div>
        </div>

        <pre className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs font-mono text-emerald-300 overflow-x-auto max-h-80 leading-relaxed">
          <code>{fullCode}</code>
        </pre>
      </div>
    </aside>
  );
}
