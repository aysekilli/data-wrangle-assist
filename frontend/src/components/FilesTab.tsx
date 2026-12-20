import { CheckCircle2, Combine, Files, RotateCcw, Trash2 } from 'lucide-react';
import type { BatchState } from '../types';
import { PlotlyChart } from './PlotlyChart';

interface FilesTabProps {
  batch: BatchState;
  busy: boolean;
  onDeleteDuplicates: () => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onResetBatch: () => Promise<void>;
  onSelectFile: (fileId: string) => Promise<void>;
  onMergeFiles: () => Promise<void>;
}

export function FilesTab({
  batch,
  busy,
  onDeleteDuplicates,
  onDeleteFile,
  onResetBatch,
  onSelectFile,
  onMergeFiles,
}: FilesTabProps) {
  const { health, files } = batch;

  return (
    <div className="space-y-4">
      {/* Batch KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Toplam Dosya</div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-lg font-semibold text-white">{health.total_files}</span>
            {health.delta_files !== 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                {health.delta_files}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Duplicate Dosya</div>
          <div className="mt-0.5 flex items-center gap-2">
            <span
              className={`text-lg font-semibold ${
                health.duplicate_files > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {health.duplicate_files}
            </span>
            {health.delta_duplicate_files !== 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                {health.delta_duplicate_files}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Toplam Satır</div>
          <div className="mt-0.5 text-lg font-semibold text-white">
            {health.total_rows.toLocaleString('tr-TR')}
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Boyut & Şema</div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-sm font-semibold text-white">{health.total_size_kb} KB</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full ${
                health.schemas_match
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {health.schemas_match ? 'Şemalar Uyumlu' : 'Farklı Sütunlar'}
            </span>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Files className="w-4 h-4 text-indigo-400" />
          Çoklu Dosya Yönetimi
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || health.duplicate_files === 0}
            onClick={() => void onDeleteDuplicates()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Duplicate Dosyaları Sil ({health.duplicate_files})
          </button>
          <button
            type="button"
            disabled={busy || files.length === 0}
            onClick={() => void onMergeFiles()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
          >
            <Combine className="w-3.5 h-3.5" />
            Aktif Dosyaları Birleştir (Concat)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onResetBatch()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Dosyaları Sıfırla
          </button>
        </div>
      </div>

      {/* Visual Chart */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-300">
            Dosya Satır Sayıları & Duplicate Durumu
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" /> Benzersiz
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" /> Duplicate
            </span>
          </div>
        </div>
        <PlotlyChart
          className="w-full h-56"
          data={[
            {
              type: 'bar',
              x: files.map((f) => f.filename),
              y: files.map((f) => f.rows),
              text: files.map((f) =>
                f.is_duplicate_file
                  ? `Duplicate (${(f.size_bytes / 1024).toFixed(1)} KB)`
                  : `${f.rows} satır`
              ),
              textposition: 'auto',
              marker: {
                color: files.map((f) => (f.is_duplicate_file ? '#f59e0b' : '#6366f1')),
              },
            },
          ]}
          layout={{
            margin: { t: 12, r: 20, b: 56, l: 50 },
            yaxis: { title: 'Satır Sayısı', gridcolor: '#1e293b' },
            xaxis: { automargin: true },
          }}
        />
      </div>

      {/* File Table */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5 font-medium">Dosya</th>
                <th className="px-4 py-2.5 font-medium">Durum</th>
                <th className="px-4 py-2.5 font-medium">Boyut</th>
                <th className="px-4 py-2.5 font-medium">Satır × Sütun</th>
                <th className="px-4 py-2.5 font-medium">Eksik %</th>
                <th className="px-4 py-2.5 font-medium text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {files.map((f) => {
                const isActive =
                  batch.active_mode === 'single_file' && batch.active_file_id === f.file_id;
                return (
                  <tr
                    key={f.file_id}
                    className={isActive ? 'bg-indigo-500/10' : 'hover:bg-slate-800/40'}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-100">{f.filename}</td>
                    <td className="px-4 py-2.5">
                      {f.is_duplicate_file ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[11px]">
                          Duplicate ≈ {f.duplicate_of}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px]">
                          <CheckCircle2 className="w-3 h-3" />
                          Benzersiz
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {(f.size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {f.rows.toLocaleString('tr-TR')} × {f.cols}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">%{f.missing_pct}</td>
                    <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onSelectFile(f.file_id)}
                        className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                          isActive
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        }`}
                      >
                        {isActive ? 'Seçili' : 'Temizle / Aç'}
                      </button>
                      <button
                        type="button"
                        disabled={busy || files.length <= 1}
                        onClick={() => void onDeleteFile(f.file_id)}
                        className="px-2 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 disabled:opacity-30 text-rose-300 text-xs cursor-pointer"
                      >
                        Sil
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
