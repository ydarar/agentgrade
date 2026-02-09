import type { ScopeFileStatus, ScopeSummary } from "@/lib/types";

interface ScopeMapProps {
  scope: ScopeSummary;
}

function statusColor(status: ScopeFileStatus): string {
  if (status === "modified") return "var(--signal-ok)";
  if (status === "sensitive") return "var(--signal-sensitive)";
  if (status === "out-of-scope") return "var(--signal-waste)";
  return "var(--text-tertiary)";
}

function statusLabel(status: ScopeFileStatus): string {
  if (status === "modified") return "modified";
  if (status === "read") return "read only";
  if (status === "sensitive") return "sensitive";
  return "out of scope";
}

export function ScopeMap({ scope }: ScopeMapProps) {
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <span className="section-label">SCOPE</span>
        <span className="mono-data text-xs text-text-tertiary">
          {scope.filesAccessed} files accessed · {scope.filesModified} modified · {scope.outOfScopeFiles} out of scope
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.8fr_1fr]">
        <div>
          <div className="rounded-md border border-border-subtle bg-bg-surface/70 p-4">
            <div className="space-y-4">
              {scope.groups.map((group) => (
                <div key={group.directory} className="rounded-md border border-border-subtle bg-bg-elevated/30 p-3">
                  <p className="mono-data text-xs text-text-tertiary">{group.directory}</p>
                  <div className="mt-3 space-y-2">
                    {group.files.map((file) => {
                      const color = statusColor(file.status);
                      return (
                        <div key={file.path} className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-3">
                          <span className="h-[6px] w-[6px]" style={{ backgroundColor: color }} />
                          <span className="truncate mono-data text-sm" style={{ color }}>
                            {file.fileName}
                          </span>
                          {file.accessCount > 1 ? (
                            <span className="mono-data text-xs text-text-tertiary">×{file.accessCount}</span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {scope.outOfScopeGroups.map((group) => (
                <div key={group.directory} className="rounded-md border border-signal-waste/40 bg-signal-waste/5 p-3">
                  <p className="mono-data text-xs text-text-tertiary">{group.directory}</p>
                  <div className="mt-3 space-y-2">
                    {group.files.map((file) => (
                      <div key={file.path} className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-3">
                        <span className="h-[6px] w-[6px] bg-signal-waste" />
                        <span className="truncate mono-data text-sm text-signal-waste">{file.fileName}</span>
                        {file.accessCount > 1 ? (
                          <span className="mono-data text-xs text-text-tertiary">×{file.accessCount}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              {(["modified", "read", "sensitive", "out-of-scope"] as const).map((status) => (
                <span key={status} className="inline-flex items-center gap-2 text-xs text-text-tertiary">
                  <span className="h-[6px] w-[6px]" style={{ backgroundColor: statusColor(status) }} />
                  {statusLabel(status)}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {scope.alerts.map((alert) => (
            <div
              key={alert.text}
              className={`border-l-2 px-3 py-2 text-sm text-text-primary ${
                alert.color === "waste" ? "border-signal-waste bg-signal-waste/5" : "border-signal-sensitive bg-signal-sensitive/5"
              }`}
            >
              {alert.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
