interface SectionHeadingProps {
  label: string;
  right?: React.ReactNode;
}

export function SectionHeading({ label, right }: SectionHeadingProps) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="section-label">{label}</span>
        <span className="h-px w-6 bg-border-subtle" aria-hidden="true" />
      </div>
      {right ? <div>{right}</div> : null}
    </div>
  );
}
