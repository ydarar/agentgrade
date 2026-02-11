"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function RefreshControls() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const refreshNow = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <button
      type="button"
      onClick={refreshNow}
      className="rounded-sm border border-border-subtle px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary transition-colors hover:border-border-focus hover:text-text-primary"
    >
      {isPending ? "Refreshing..." : "Refresh"}
    </button>
  );
}
