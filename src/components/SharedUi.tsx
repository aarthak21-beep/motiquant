import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Upload,
} from 'lucide-react';
import type { BuildupType } from '../types';

interface PanelProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Panel({ title, subtitle, actions, children, className = '' }: PanelProps) {
  return (
    <section
      className={`bg-[#0E1420] border border-slate-800/90 rounded-lg ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/80">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-slate-100 tracking-tight truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  subvalue?: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'accent';
}

export function KpiCard({ label, value, subvalue, tone = 'neutral' }: KpiCardProps) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-400'
      : tone === 'negative'
        ? 'text-rose-400'
        : tone === 'accent'
          ? 'text-amber-400'
          : 'text-slate-100';

  return (
    <div className="bg-[#0E1420] border border-slate-800/90 rounded-lg px-4 py-3.5 flex flex-col justify-between">
      <span className="text-xs font-medium text-slate-400 truncate">{label}</span>
      <div className={`text-lg sm:text-xl font-semibold font-mono tabular-nums mt-1.5 ${toneClass}`}>
        {value}
      </div>
      {subvalue && (
        <div className="text-xs text-slate-400 font-mono tabular-nums mt-1 truncate">
          {subvalue}
        </div>
      )}
    </div>
  );
}

interface EmptyDataStateProps {
  title: string;
  description: string;
  onUploadClick?: () => void;
  actionLabel?: string;
}

export function EmptyDataState({
  title,
  description,
  onUploadClick,
  actionLabel = 'Upload EOD CSV',
}: EmptyDataStateProps) {
  return (
    <div className="bg-[#0E1420] border border-slate-800/90 rounded-lg p-8 sm:p-12 text-center">
      <div className="max-w-md mx-auto">
        <h3 className="text-base font-semibold text-slate-100">{title}</h3>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">{description}</p>
        {onUploadClick && (
          <button
            type="button"
            onClick={onUploadClick}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{actionLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Loading analytics">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-24 bg-[#0E1420] border border-slate-800/80 rounded-lg"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="h-72 bg-[#0E1420] border border-slate-800/80 rounded-lg" />
        <div className="h-72 bg-[#0E1420] border border-slate-800/80 rounded-lg" />
      </div>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-rose-950/30 border border-rose-800/60 rounded-lg p-4 flex items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-rose-200">Unable to load data</p>
          <p className="text-xs text-rose-300/90 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium text-rose-100 bg-rose-900/50 hover:bg-rose-800/60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function BuildupText({ buildup }: { buildup: BuildupType }) {
  if (buildup === 'Long Buildup') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        <span>Long Buildup</span>
      </span>
    );
  }
  if (buildup === 'Short Buildup') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 whitespace-nowrap">
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        <span>Short Buildup</span>
      </span>
    );
  }
  if (buildup === 'Short Covering') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 whitespace-nowrap">
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        <span>Short Covering</span>
      </span>
    );
  }
  if (buildup === 'Long Unwinding') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 whitespace-nowrap">
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        <span>Long Unwinding</span>
      </span>
    );
  }
  if (buildup === 'Neutral') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400 whitespace-nowrap">
        <Minus className="w-3 h-3 shrink-0" />
        <span>Neutral</span>
      </span>
    );
  }
  return <span className="text-xs text-slate-500 whitespace-nowrap">Insufficient Data</span>;
}
