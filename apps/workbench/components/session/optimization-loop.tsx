import type { SessionViewModel } from "@/lib/types";

interface OptimizationLoopProps {
  loop: SessionViewModel["optimizationLoop"];
}

function focusLabel(focusArea: SessionViewModel["optimizationLoop"]["focusArea"]): string {
  if (focusArea === "setup") return "SETUP FIRST";
  if (focusArea === "retry") return "RETRY CONTROL";
  if (focusArea === "scope") return "SCOPE DISCIPLINE";
  return "WASTE REDUCTION";
}

function deltaTone(current: number, target: number): string {
  return current > target ? "text-signal-waste" : "text-signal-ok";
}

export function OptimizationLoop({ loop }: OptimizationLoopProps) {
  const topActions = loop.actions.slice(0, 3);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <span className="section-label">OPTIMIZATION LOOP</span>
        <span className="mono-data text-xs text-text-tertiary">
          {focusLabel(loop.focusArea)} · next {loop.sessions} sessions
        </span>
      </div>

      <p className="mb-5 text-sm text-text-secondary">{loop.objective}</p>

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-border-subtle bg-bg-elevated/40 p-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary">Waste</p>
          <p className={`mono-data mt-2 text-lg ${deltaTone(loop.currentWaste, loop.targetWaste)}`}>
            {Math.round(loop.currentWaste)}% → {Math.round(loop.targetWaste)}%
          </p>
        </div>
        <div className="rounded-md border border-border-subtle bg-bg-elevated/40 p-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary">Retry</p>
          <p className={`mono-data mt-2 text-lg ${deltaTone(loop.currentRetry, loop.targetRetry)}`}>
            {Math.round(loop.currentRetry)}% → {Math.round(loop.targetRetry)}%
          </p>
        </div>
        <div className="rounded-md border border-border-subtle bg-bg-elevated/40 p-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-text-tertiary">MCP</p>
          <p className={`mono-data mt-2 text-lg ${loop.mcpConfigured ? "text-signal-ok" : "text-signal-waste"}`}>
            {loop.mcpToolCount} tools · {loop.mcpConfigured ? "configured" : "needs setup"}
          </p>
        </div>
      </div>

      {topActions.length > 0 ? (
        <div className="space-y-3">
          {topActions.map((action) => (
            <div
              key={action.id}
              className="rounded-md border border-border-subtle bg-bg-surface/60 px-4 py-3"
            >
              <p className="text-sm text-text-primary">{action.title}</p>
              <p className="mt-1 text-xs text-text-tertiary">{action.why}</p>
              {action.steps[0] ? <p className="mt-2 text-xs text-text-secondary">First step: {action.steps[0]}</p> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-5 border-t border-border-subtle pt-4">
        <p className="mb-2 text-[10px] uppercase tracking-[0.12em] text-text-tertiary">Execution Checklist</p>
        <div className="space-y-2">
          {loop.checklist.map((step) => (
            <p key={step} className="text-sm text-text-secondary">
              {step}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
