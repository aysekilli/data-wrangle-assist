import { useRef, useState, type DragEvent } from 'react';
import { FileSpreadsheet, Files, Sparkles, UploadCloud } from 'lucide-react';

interface UploadScreenProps {
  onUploadFiles: (files: File[]) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onLoadSampleBatch: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function UploadScreen({
  onUploadFiles,
  onLoadSample,
  onLoadSampleBatch,
  loading,
  error,
}: UploadScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) void onUploadFiles(files);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-xl w-full space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            Görsel Veri Temizleme Stüdyosu
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Data Wrangle Assist
          </h1>
          <p className="text-sm text-slate-400">
            Tek veya birden fazla CSV/Excel dosyası yükle; duplicate dosyaları ve satırları tek
            tıkla temizle, korelasyon matrisini gör ve Python (pandas) kodunu al.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
            dragging
              ? 'border-indigo-400 bg-indigo-500/10'
              : 'border-slate-700 bg-slate-900/60 hover:border-slate-500 hover:bg-slate-900'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) void onUploadFiles(files);
            }}
          />
          <UploadCloud className="w-11 h-11 text-indigo-400 mx-auto mb-3" />
          <p className="text-base font-medium text-slate-200">
            Tek veya çoklu dosya sürükle / seçmek için tıkla
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Desteklenen formatlar: .csv, .xlsx, .xls (çoklu seçim desteklenir)
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void onLoadSample()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {loading ? 'Yükleniyor...' : 'Örnek Tek CSV (housing_dirty.csv)'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onLoadSampleBatch()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
          >
            <Files className="w-4 h-4 text-amber-400" />
            {loading ? 'Yükleniyor...' : 'Örnek Çoklu CSV Seti (4 dosya · 2 duplicate)'}
          </button>
        </div>
      </div>
    </div>
  );
}
