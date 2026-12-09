export function App() {
  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <header className="flex h-11 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4">
        <div className="flex items-center gap-2">
          <span className="font-num inline-flex h-6 w-6 items-center justify-center border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wider text-[var(--text-primary)]">
            CS
          </span>
          <span className="text-[13px] font-semibold tracking-wide text-[var(--text-primary)]">
            CAREER SIMULATOR
          </span>
        </div>
        <span className="font-num text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
          PHASE 1 READY
        </span>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <section className="border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5">
          <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
            CS 职业生涯模拟器
          </h1>
          <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
            基础工程脚手架与设计 Token 已就绪，核心数据层与模拟引擎将在后续阶段依次接入。
          </p>
        </section>
      </main>
    </div>
  );
}
