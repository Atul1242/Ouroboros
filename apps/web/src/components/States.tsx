import { AlertCircle, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { copy } from '../copy/en';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-(--radius-card) bg-fog-100 ${className}`}
    />
  );
}

/** Hero-shaped placeholder while the first trip view loads. */
export function TripSkeleton() {
  return (
    <div role="status" aria-label={copy.common.loading} className="flex flex-col gap-4">
      <Skeleton className="h-10 w-40 rounded-full" />
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

interface ErrorProps {
  title: string;
  detail?: string | undefined;
  onRetry?: (() => void) | undefined;
  children?: ReactNode;
}

export function ErrorState({ title, detail, onRetry, children }: ErrorProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-(--radius-card) border border-state-missed bg-state-missed-bg p-4 text-ink-900"
    >
      <p className="flex items-center gap-2 font-semibold text-state-missed">
        <AlertCircle aria-hidden="true" size={20} />
        {title}
      </p>
      {detail && <p className="text-sm">{detail}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-(--radius-control) bg-ink-900 px-4 font-semibold text-fog-50"
        >
          <RotateCw aria-hidden="true" size={18} />
          {copy.common.retry}
        </button>
      )}
      {children}
    </div>
  );
}
