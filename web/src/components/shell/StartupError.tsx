import { Logo } from '../ui/Logo';

/** The library would not open: the real error, and a way to try again. */
export function StartupError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <main className="grid h-full place-items-center overflow-auto bg-bg p-6 text-fg">
      <section role="alert" className="w-full max-w-xl rounded-2xl border border-line bg-panel p-7 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <Logo className="size-9 shrink-0" animated={false} />
          <h1 className="text-2xl font-semibold">Orbit couldn’t finish starting</h1>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          The library or settings request failed. The details below can help identify why this installation opened without its interface.
        </p>
        <pre className="mt-4 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-panel2 p-3 text-xs text-rose-300">{error}</pre>
        <button
          type="button"
          onClick={onRetry}
          className="btn-accent mt-5 rounded-xl px-5 py-2.5 font-semibold"
        >
          Retry startup
        </button>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          If this repeats, launch <code>orbit</code> from a terminal and include its error output when reporting the problem.
        </p>
      </section>
    </main>
  );
}
