interface NarrativeSummaryProps {
  paragraphs: string[];
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={`${part}-${index}`} className="font-semibold text-text-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={`${part}-${index}`}
          className="rounded-xs bg-bg-recessed px-1 py-[1px] mono-data text-xs text-text-primary"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <span key={`${part}-${index}`}>{part}</span>;
  });
}

export function NarrativeSummary({ paragraphs }: NarrativeSummaryProps) {
  const rendered = paragraphs.length > 0 ? paragraphs : ["Run `agentgrade init` to start collecting and summarizing sessions."];

  return (
    <div>
      <div className="mb-4">
        <span className="section-label">SESSION SUMMARY</span>
      </div>

      <div>
        <div className="space-y-4 text-sm leading-[1.8] text-text-secondary">
          {rendered.map((paragraph, index) => (
            <p key={`${paragraph}-${index}`}>{renderInline(paragraph)}</p>
          ))}
        </div>

        <div className="mt-5 border-t border-border-subtle pt-4">
          <p className="text-xs text-text-tertiary">
            Get personalized recommendations → CLAUDE.md rules, MCP config changes, model selection
          </p>
          <p className="mt-2 text-xs text-text-tertiary/60">agentgrade pro · coming soon</p>
        </div>
      </div>
    </div>
  );
}
