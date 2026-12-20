import { useState } from 'react';
import {
  BarChart3,
  Download,
  FileCode2,
  Files,
  FolderOpen,
  Grid2x2,
  Sparkles,
  Table2,
  Wand2,
} from 'lucide-react';
import type { BatchState, OperationStep, SessionState } from './types';
import { api } from './api/client';
import { UploadScreen } from './components/UploadScreen';
import { HealthBar } from './components/HealthBar';
import { FilesTab } from './components/FilesTab';
import { CleanTab } from './components/CleanTab';
import { CorrelationTab } from './components/CorrelationTab';
import { DistributionTab } from './components/DistributionTab';
import { PreviewTab } from './components/PreviewTab';
import { RightPanel } from './components/RightPanel';

type TabKey = 'files' | 'clean' | 'correlation' | 'distribution' | 'preview';

export function App() {
  const [batch, setBatch] = useState<BatchState | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const [tab, setTab] = useState<TabKey>('clean');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUploadFiles = async (files: File[]) => {
    setBusy(true);
    setError(null);
    try {
      if (files.length === 1) {
        const next = await api.uploadFile(files[0]);
        setBatch(null);
        setSession(next);
        setTab('clean');
      } else {
        const nextBatch = await api.uploadBatch(files);
        setBatch(nextBatch);
        setSession(nextBatch.active_session);
        setTab('files');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dosya yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.loadSample();
      setBatch(null);
      setSession(next);
      setTab('clean');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Örnek veri yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSampleBatch = async () => {
    setBusy(true);
    setError(null);
    try {
      const nextBatch = await api.loadSampleBatch();
      setBatch(nextBatch);
      setSession(nextBatch.active_session);
      setTab('files');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Örnek çoklu CSV yüklenemedi.');
    } finally {
      setBusy(false);
    }
  };

  const runBatchAction = async (
    action: (bid: string) => Promise<BatchState>,
    nextTab?: TabKey
  ) => {
    if (!batch) return;
    setBusy(true);
    setError(null);
    try {
      const nextBatch = await action(batch.batch_id);
      setBatch(nextBatch);
      setSession(nextBatch.active_session);
      if (nextTab) setTab(nextTab);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dosya grubu işlemi başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async (step: OperationStep) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.applyOperation(session.session_id, step);
      setSession(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem uygulanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.undo(session.session_id);
      setSession(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Geri alma başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.reset(session.session_id);
      setSession(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sıfırlama başarısız.');
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <UploadScreen
        onUploadFiles={handleUploadFiles}
        onLoadSample={handleLoadSample}
        onLoadSampleBatch={handleLoadSampleBatch}
        loading={busy}
        error={error}
      />
    );
  }

  const tabs: { key: TabKey; label: string; icon: typeof Wand2 }[] = [
    ...(batch
      ? [{ key: 'files' as const, label: `Dosyalar (${batch.health.total_files})`, icon: Files }]
      : []),
    { key: 'clean', label: 'Temizlik', icon: Wand2 },
    { key: 'correlation', label: 'Korelasyon', icon: Grid2x2 },
    { key: 'distribution', label: 'Dağılım', icon: BarChart3 },
    { key: 'preview', label: 'Veri Tablosu', icon: Table2 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Topbar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1440px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 font-bold text-white text-base">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              Data Wrangle Assist
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-xs text-slate-300">
              {session.filename} · {session.health.rows.toLocaleString('tr-TR')} × {session.health.cols}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBatch(null);
                setSession(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Yeni Dosya
            </button>
            <a
              href={api.csvDownloadUrl(session.session_id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white"
            >
              <Download className="w-3.5 h-3.5" />
              Temiz CSV İndir
            </a>
            <a
              href={api.codeDownloadUrl(session.session_id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              .py İndir
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1440px] w-full mx-auto px-4 py-4 space-y-4 flex-1">
        <HealthBar health={session.health} />

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300 flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-200 hover:underline cursor-pointer"
            >
              Kapat
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Workspace */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {tab === 'files' && batch && (
              <FilesTab
                batch={batch}
                busy={busy}
                onDeleteDuplicates={() => runBatchAction(api.deleteDuplicateFiles)}
                onDeleteFile={(fid) => runBatchAction((bid) => api.deleteBatchFile(bid, fid))}
                onResetBatch={() => runBatchAction(api.resetBatch)}
                onSelectFile={(fid) =>
                  runBatchAction((bid) => api.selectBatchFile(bid, fid), 'clean')
                }
                onMergeFiles={() => runBatchAction(api.mergeBatchFiles, 'clean')}
              />
            )}
            {tab === 'clean' && (
              <CleanTab state={session} busy={busy} onApply={handleApply} />
            )}
            {tab === 'correlation' && (
              <CorrelationTab
                sessionId={session.session_id}
                historyLen={session.history.length}
              />
            )}
            {tab === 'distribution' && (
              <DistributionTab
                sessionId={session.session_id}
                historyLen={session.history.length}
                columns={session.columns}
              />
            )}
            {tab === 'preview' && (
              <PreviewTab
                sessionId={session.session_id}
                historyLen={session.history.length}
              />
            )}
          </div>

          {/* Right Panel */}
          <div className="lg:col-span-4">
            <RightPanel
              sessionId={session.session_id}
              history={session.history}
              fullCode={session.full_code}
              busy={busy}
              onUndo={handleUndo}
              onReset={handleReset}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
