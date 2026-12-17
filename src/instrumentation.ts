import type { Instrumentation } from "next";

// Report only fixed labels. Never transmit the message, stack, path, headers or request body.
export function labels(name: string, type: string) {
  const surface =
    type === "render" ||
    type === "route" ||
    type === "action" ||
    type === "proxy"
      ? type
      : "other";
  const category =
    name === "TimeoutError" || name === "AbortError"
      ? "timeout"
      : name === "TypeError"
        ? "type"
        : name === "RangeError"
          ? "range"
          : name === "NetworkError"
            ? "network"
            : "other";
  return { surface, category };
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  _request,
  context,
) => {
  if (process.env.VERCEL_ENV !== "production") return;
  try {
    const { surface, category } = labels(
      err instanceof Error ? err.name : "other",
      context.routeType,
    );
    const key = Symbol.for("@vercel/request-context");
    const contextStore = globalThis as typeof globalThis & {
      [key]?: { get?: () => { headers?: Record<string, string> } | undefined };
    };
    const token =
      contextStore[key]?.get?.()?.headers?.["x-vercel-oidc-token"] ??
      process.env.VERCEL_OIDC_TOKEN;
    if (!token) throw Error();
    const response = await fetch(
      "https://hq.octopusb2b.com/api/operations/runtime",
      {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(1800),
        headers: {
          authorization: "Bearer " + token,
          "x-octopus-surface": surface,
          "x-octopus-category": category,
        },
      },
    );
    if (response.status !== 204) throw Error();
  } catch {
    console.warn("operations.error_counter_unavailable");
  }
};
