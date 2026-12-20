import { useEffect, useMemo, useState } from 'react';
import { CopyCheck, Eraser, Scissors, Sparkles, Trash2 } from 'lucide-react';
import type { OperationStep, OutlierPreviewResponse, SessionState } from '../types';
import { api } from '../api/client';
import { PlotlyChart } from './PlotlyChart';

interface CleanTabProps {
  state: SessionState;
  busy: boolean;
  onApply: (step: OperationStep) => Promise<void>;
}

export function CleanTab({ state, busy, onApply }: CleanTabProps) {
  const { columns, health } = state;
  const numericCols = useMemo(() => columns.filter((c) => c.kind === 'numeric'), [columns]);
  const missingCols = useMemo(() => columns.filter((c) => c.missing_count > 0), [columns]);

  // Duplicates
  const [dupKeep, setDupKeep] = useState<'first' | 'last' | 'none'>('first');
  const [dupSubset, setDupSubset] = useState<string[]>([]);

  // Missing
  const [missCol, setMissCol] = useState<string>('');
  const [missStrategy, setMissStrategy] = useState<
    'median' | 'mean' | 'mode' | 'constant' | 'drop_rows' | 'drop_col'
  >('median');
  const [constVal, setConstVal] = useState<string>('');

  // Outliers
  const [outCol, setOutCol] = useState<string>('');
  const [outMethod, setOutMethod] = useState<'iqr' | 'zscore'>('iqr');
  const [outThreshold, setOutThreshold] = useState<number>(1.5);
  const [outPreview, setOutPreview] = useState<OutlierPreviewResponse | null>(null);

  // Text & Type
  const [textCol, setTextCol] = useState<string>('');
  const [stripText, setStripText] = useState<boolean>(true);
  const [textCase, setTextCase] = useState<'none' | 'lower' | 'upper' | 'title'>('title');
  const [castCol, setCastCol] = useState<string>('');
  const [castTarget, setCastTarget] = useState<'numeric' | 'string' | 'datetime'>('numeric');
  const [dropCol, setDropCol] = useState<string>('');

  useEffect(() => {
    if (missingCols.length > 0 && !missingCols.some((c) => c.name === missCol)) {
      setMissCol(missingCols[0].name);
    } else if (missingCols.length === 0 && columns.length > 0 && !missCol) {
      setMissCol(columns[0].name);
    }
  }, [missingCols, columns, missCol]);

  useEffect(() => {
    if (numericCols.length > 0 && !numericCols.some((c) => c.name === outCol)) {
      setOutCol(numericCols[0].name);
    }
  }, [numericCols, outCol]);

  useEffect(() => {
    if (columns.length > 0) {
      if (!columns.some((c) => c.name === textCol)) setTextCol(columns[0].name);
      if (!columns.some((c) => c.name === castCol)) setCastCol(columns[0].name);
      if (!columns.some((c) => c.name === dropCol)) setDropCol(columns[0].name);
    }
  }, [columns, textCol, castCol, dropCol]);

  useEffect(() => {
    if (!outCol) {
      setOutPreview(null);
      return;
    }
    let cancelled = false;
    api
      .getOutliers(state.session_id, outCol, outMethod, outThreshold)
      .then((res) => {
        if (!cancelled) setOutPreview(res);
      })
      .catch(() => {
        if (!cancelled) setOutPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [state.session_id, state.history.length, outCol, outMethod, outThreshold]);

  const selectedMissColInfo = columns.find((c) => c.name === missCol);

  const toggleSubsetCol = (name: string) => {
    setDupSubset((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const handleApplyMissing = () => {
    if (!missCol) return;
    if (missStrategy === 'drop_rows') {
      void onApply({ op: 'drop_missing_rows', columns: [missCol] });
      return;
    }
    if (missStrategy === 'drop_col') {
      void onApply({ op: 'drop_columns', columns: [missCol] });
      return;
    }
    void onApply({
      op: 'fill_missing',
      column: missCol,
      strategy: missStrategy,
      value: missStrategy === 'constant' ? constVal : undefined,
    });
  };

  return (
    <div className="space-y-4">
      {/* 1. Duplicate Rows */}
      <section className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <CopyCheck className="w-4 h-4 text-indigo-400" />
              Duplicate Satırlar
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Mevcut tekrar eden satır sayısı:{' '}
              <span
                className={
                  health.duplicate_rows > 0 ? 'text-amber-300 font-semibold' : 'text-emerald-400 font-semibold'
                }
              >
                {health.duplicate_rows}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={dupKeep}
              onChange={(e) => setDupKeep(e.target.value as 'first' | 'last' | 'none')}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="first">İlkini tut (first)</option>
              <option value="last">Sonuncuyu tut (last)</option>
              <option value="none">Hepsini sil (False)</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onApply({
                  op: 'drop_duplicates',
                  keep: dupKeep,
                  subset: dupSubset.length > 0 ? dupSubset : null,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Duplicate Satırları Sil
            </button>
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-400 mb-1.5">
            Belirli sütunlara göre kontrol (boş bırakılırsa tüm sütunlar):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {columns.map((c) => {
              const active = dupSubset.includes(c.name);
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => toggleSubsetCol(c.name)}
                  className={`px-2 py-0.5 rounded-md text-xs border cursor-pointer transition-colors ${
                    active
                      ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Missing Values */}
      <section className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Eraser className="w-4 h-4 text-indigo-400" />
              Eksik Veriler (Missing Values)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Toplam eksik hücre: {health.missing_cells} (%{health.missing_pct})
            </p>
          </div>
          <button
            type="button"
            disabled={busy || health.missing_cells === 0}
            onClick={() => void onApply({ op: 'drop_missing_rows' })}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 cursor-pointer"
          >
            Eksik İçeren Tüm Satırları Sil
          </button>
        </div>

        {missingCols.length > 0 ? (
          <PlotlyChart
            className="w-full h-52"
            data={[
              {
                type: 'bar',
                orientation: 'h',
                y: missingCols.map((c) => c.name),
                x: missingCols.map((c) => c.missing_pct),
                text: missingCols.map((c) => `%${c.missing_pct} (${c.missing_count})`),
                textposition: 'auto',
                marker: { color: '#f59e0b' },
              },
            ]}
            layout={{
              margin: { t: 10, r: 24, b: 36, l: 120 },
              xaxis: { title: 'Eksik Oranı (%)', gridcolor: '#1e293b' },
              yaxis: { automargin: true },
            }}
          />
        ) : (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-300">
            Hiç eksik veri kalmadı.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <select
            value={missCol}
            onChange={(e) => setMissCol(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
          >
            {columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.missing_count} eksik)
              </option>
            ))}
          </select>

          <select
            value={missStrategy}
            onChange={(e) =>
              setMissStrategy(
                e.target.value as 'median' | 'mean' | 'mode' | 'constant' | 'drop_rows' | 'drop_col'
              )
            }
            className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
          >
            {selectedMissColInfo?.kind === 'numeric' && (
              <>
                <option value="median">Median ile doldur</option>
                <option value="mean">Ortalama (mean) ile doldur</option>
              </>
            )}
            <option value="mode">En sık değer (mode) ile doldur</option>
            <option value="constant">Sabit değer ile doldur</option>
            <option value="drop_rows">Bu sütunda eksik satırları sil</option>
            <option value="drop_col">Sütunu tamamen sil</option>
          </select>

          {missStrategy === 'constant' && (
            <input
              type="text"
              placeholder="Değer girin..."
              value={constVal}
              onChange={(e) => setConstVal(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 w-36"
            />
          )}

          <button
            type="button"
            disabled={busy || !missCol}
            onClick={handleApplyMissing}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
          >
            Uygula
          </button>
        </div>
      </section>

      {/* 3. Outliers */}
      <section className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Scissors className="w-4 h-4 text-indigo-400" />
              Aykırı Değerler (Outliers)
            </h3>
            {outPreview && (
              <p className="text-xs text-slate-400 mt-0.5">
                Tespit edilen aykırı değer:{' '}
                <span className="text-amber-300 font-semibold">
                  {outPreview.outlier_count} (%{outPreview.outlier_pct})
                </span>{' '}
                · Sınırlar: [{outPreview.lower_bound ?? '-'}, {outPreview.upper_bound ?? '-'}]
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={outCol}
              onChange={(e) => setOutCol(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={outMethod}
              onChange={(e) => {
                const m = e.target.value as 'iqr' | 'zscore';
                setOutMethod(m);
                setOutThreshold(m === 'iqr' ? 1.5 : 3.0);
              }}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="iqr">IQR</option>
              <option value="zscore">Z-Score</option>
            </select>

            <input
              type="number"
              step="0.1"
              min="0.5"
              value={outThreshold}
              onChange={(e) => setOutThreshold(Number(e.target.value) || 1.5)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-200 w-16"
            />

            <button
              type="button"
              disabled={busy || !outCol}
              onClick={() =>
                void onApply({
                  op: 'handle_outliers',
                  column: outCol,
                  method: outMethod,
                  threshold: outThreshold,
                  action: 'clip',
                })
              }
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
            >
              Kırp (Clip)
            </button>
            <button
              type="button"
              disabled={busy || !outCol}
              onClick={() =>
                void onApply({
                  op: 'handle_outliers',
                  column: outCol,
                  method: outMethod,
                  threshold: outThreshold,
                  action: 'drop',
                })
              }
              className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
            >
              Satırları Sil
            </button>
          </div>
        </div>

        {outPreview && outPreview.boxplot_values.length > 0 && (
          <PlotlyChart
            className="w-full h-44"
            data={[
              {
                type: 'box',
                x: outPreview.boxplot_values,
                name: outCol,
                boxpoints: 'outliers',
                marker: { color: '#818cf8' },
              },
            ]}
            layout={{
              margin: { t: 10, r: 20, b: 36, l: 70 },
              xaxis: { gridcolor: '#1e293b' },
            }}
          />
        )}
      </section>

      {/* 4. Column & Text Tools */}
      <section className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            Sütun & Metin Temizliği
          </h3>
          <button
            type="button"
            disabled={busy || health.constant_columns.length === 0}
            onClick={() => void onApply({ op: 'drop_constant_columns' })}
            className="px-3 py-1.5 rounded-lg bg-amber-600/80 hover:bg-amber-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
          >
            Sabit Sütunları Sil ({health.constant_columns.length})
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {/* Clean text */}
          <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3 space-y-2">
            <div className="text-xs font-medium text-slate-300">Metin Standardizasyonu</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={textCol}
                onChange={(e) => setTextCol(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200"
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={stripText}
                  onChange={(e) => setStripText(e.target.checked)}
                />
                strip
              </label>
              <select
                value={textCase}
                onChange={(e) =>
                  setTextCase(e.target.value as 'none' | 'lower' | 'upper' | 'title')
                }
                className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200"
              >
                <option value="title">Title Case</option>
                <option value="lower">lowercase</option>
                <option value="upper">UPPERCASE</option>
                <option value="none">Harf değiştirme</option>
              </select>
              <button
                type="button"
                disabled={busy || !textCol}
                onClick={() =>
                  void onApply({
                    op: 'clean_text',
                    column: textCol,
                    strip: stripText,
                    case: textCase,
                  })
                }
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs text-white cursor-pointer"
              >
                Temizle
              </button>
            </div>
          </div>

          {/* Type cast & drop column */}
          <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3 space-y-2">
            <div className="text-xs font-medium text-slate-300">Tip Dönüştür / Sütun Sil</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={castCol}
                onChange={(e) => setCastCol(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200"
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.dtype})
                  </option>
                ))}
              </select>
              <select
                value={castTarget}
                onChange={(e) =>
                  setCastTarget(e.target.value as 'numeric' | 'string' | 'datetime')
                }
                className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-200"
              >
                <option value="numeric">numeric</option>
                <option value="string">string</option>
                <option value="datetime">datetime</option>
              </select>
              <button
                type="button"
                disabled={busy || !castCol}
                onClick={() =>
                  void onApply({
                    op: 'cast_type',
                    column: castCol,
                    target_type: castTarget,
                  })
                }
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs text-white cursor-pointer"
              >
                Dönüştür
              </button>
              <button
                type="button"
                disabled={busy || !castCol}
                onClick={() => void onApply({ op: 'drop_columns', columns: [castCol] })}
                className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 disabled:opacity-50 text-xs text-white cursor-pointer"
              >
                Sütunu Sil
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
