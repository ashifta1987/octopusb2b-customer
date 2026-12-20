import type { ReactNode } from "react";

export function ExpandableSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="portal-section min-w-0 border-t border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center rounded-lg">
        <h2 className="flex w-full items-center justify-between gap-3 text-lg font-bold tracking-tight text-navy">
          {title}
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-white text-xl text-primary" />
        </h2>
      </summary>
      <div className="min-w-0 space-y-4 pt-2">{children}</div>
    </details>
  );
}
