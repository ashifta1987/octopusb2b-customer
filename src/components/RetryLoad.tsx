"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function RetryLoad() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} aria-busy={pending}
    className="min-h-11 rounded-button bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60"
    onClick={() => start(() => router.refresh())}>
    {pending ? "Retrying…" : "Try again"}
  </button>;
}
