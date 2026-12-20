import type { HealthSummary } from '../types';

interface HealthBarProps {
  health: HealthSummary;
}

function DeltaBadge({
  value,
  suffix = '',
  invertGood = false,
}: {
  value: number;
  suffix?: string;
  invertGood?: boolean;
}) {
  if (value === 0) return null;
  const isNegative = value < 0;
  const good = invertGood ? !isNegative : isNegative;
  const sign = value > 0 ? '+' : '';
  return (
    <span
      className={`text-xs font-medium px-2 py-0.5 rounded-full ${
        good ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
      }`}
    >
      {sign}
      {value}
      {suffix}
    </span>
  );
}

export function HealthBar({ health }: HealthBarProps) {
  const dupGood = health.duplicate_rows === 0;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3">
        <div className="text-xs text-slate-400">Satır Sayısı</div>
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xl font-semibold text-white">
            {health.rows.toLocaleString('tr-TR')}
          </span>
          <DeltaBadge value={health.delta_rows} />
        </div>
      </div>

      <div className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3">
        <div className="text-xs text-slate-400">Eksik Veri</div>
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xl font-semibold text-white">%{health.missing_pct}</span>
          <DeltaBadge value={health.delta_missing_pct} suffix="%" />
        </div>
      </div>

      <div className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3">
        <div className="text-xs text-slate-400">Duplicate Satırlar</div>
        <div className="mt-1 flex items-center gap-2">
          <span
            className={`text-xl font-semibold ${
              dupGood ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {health.duplicate_rows.toLocaleString('tr-TR')}
          </span>
          <DeltaBadge value={health.delta_duplicates} />
        </div>
      </div>

      <div className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3">
        <div className="text-xs text-slate-400">Sütun & Bellek</div>
        <div className="mt-1 flex items-center gap-2">
          <span className="text-xl font-semibold text-white">{health.cols}</span>
          <span className="text-xs text-slate-400">· {health.memory_mb} MB</span>
          {health.constant_columns.length > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
              {health.constant_columns.length} sabit
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
