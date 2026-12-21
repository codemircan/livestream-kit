import { isHealthResponse } from '@livestream-kit/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Server } from 'lucide-react';
import { Navigate, Route, Routes } from 'react-router';
import { en } from './en';
import { ThemeSwitch } from './ThemeSwitch';
import { cn } from './lib/utils';

async function checkHealth({ signal }: { signal: AbortSignal }) {
  const response = await fetch('/api/v1/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    cache: 'no-store',
  });
  if (!response.ok || !isHealthResponse(await response.json())) throw new Error(en.offline);
  return true;
}

function Connection() {
  const { isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: checkHealth,
    retry: false,
    refetchInterval: 30000,
    networkMode: 'always',
  });
  const label = isPending ? en.checking : isError ? en.offline : en.online;
  return (
    <button
      type="button"
      title={en.refresh}
      aria-label={label + '. ' + en.refresh}
      onClick={() => void refetch()}
      disabled={isFetching}
      className="group inline-flex items-center gap-2.5 rounded-md py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <span
        className={cn(
          'size-2 rounded-full ring-4',
          isPending
            ? 'bg-amber-400 ring-amber-400/15'
            : isError
              ? 'bg-red-500 ring-red-500/10'
              : 'bg-emerald-500 ring-emerald-500/10',
        )}
      />
      <span role="status" className="max-sm:sr-only">
        {label}
      </span>
      <RefreshCw
        size={14}
        aria-hidden="true"
        className={cn(
          'opacity-60 group-hover:opacity-100',
          isFetching && 'motion-safe:animate-spin',
        )}
      />
    </button>
  );
}

function Dashboard() {
  return (
    <main className="frame py-8 sm:py-12">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-[1.7rem] font-semibold tracking-[-0.04em] sm:text-[2rem]">
          {en.dashboard}
        </h1>
        <span className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-[13px] font-medium text-muted-foreground">
          <Server size={15} aria-hidden="true" />
          {en.hosting}
        </span>
      </div>
      <section className="canvas relative isolate flex flex-col items-center justify-center overflow-hidden rounded-3xl border bg-card px-5 py-16 text-center">
        <img alt="" src="/kit.svg" width="420" height="270" className="w-full max-w-[400px]" />
        <h2 className="mt-6 text-2xl font-semibold tracking-[-0.035em] sm:text-[1.8rem]">
          {en.welcome}
        </h2>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">{en.empty}</p>
      </section>
    </main>
  );
}

export function App() {
  return (
    <>
      <header className="border-b bg-card">
        <div className="frame flex h-[76px] items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.04em] sm:text-[21px]">
            <img src="/mark.svg" alt="" width="38" height="38" className="size-8 sm:size-[38px]" />
            {en.product}
          </div>
          <div className="flex items-center gap-3 sm:gap-6">
            <Connection />
            <div className="h-6 border-l max-sm:hidden" />
            <ThemeSwitch />
          </div>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
