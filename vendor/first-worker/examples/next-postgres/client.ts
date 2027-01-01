// If /reports is a page, use "/api/reports" here and pass reportPath to handleReportRequest.
export const reportPath: "/reports" | "/api/reports" = "/reports";

// The server identifies the owner and keeps the saved report.
type Exception = {
  orderId: string;
  problem: "underpaid" | "overcharged" | "possible_duplicate";
  differenceCents: number;
};

export type ReportState =
  | { status: "pending"; retryAfter: string | null }
  | { status: "failed" | "missing" | "conflict" | "unknown" }
  | { status: "rejected"; code: number }
  | { status: "succeeded"; result: {
      month: string; ordersChecked: number; overpaidCents: number; underpaidCents: number; exceptions: Exception[];
    } };

const unknown = Object.freeze({ status: "unknown" } as const);
const rejected: Record<number, string> = {
  400: "invalid_request", 401: "unauthenticated", 403: "forbidden", 413: "too_large", 415: "json_required",
};
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown): v is number => Number.isSafeInteger(v);

// Only return fields from report.mts, for the requested month.
function finished(value: unknown, month: string): ReportState {
  if (!record(value) || value["month"] !== month) return unknown;
  const { ordersChecked, overpaidCents, underpaidCents, exceptions } = value;
  if (!integer(ordersChecked) || !Array.isArray(exceptions) || ordersChecked < exceptions.length) return unknown;
  const rows: Exception[] = [];
  const seen = new Set<string>();
  let over = 0, under = 0;
  for (const item of exceptions) {
    if (!record(item)) return unknown;
    const { orderId, problem, differenceCents } = item;
    if (typeof orderId !== "string" || !orderId || seen.has(orderId)) return unknown;
    if (problem !== "underpaid" && problem !== "overcharged" && problem !== "possible_duplicate") return unknown;
    if (!integer(differenceCents) || differenceCents === 0) return unknown;
    if ((differenceCents < 0) !== (problem === "underpaid")) return unknown;
    seen.add(orderId);
    rows.push({ orderId, problem, differenceCents });
    over += Math.max(differenceCents, 0);
    under += Math.max(-differenceCents, 0);
  }
  if (!integer(overpaidCents) || overpaidCents !== over) return unknown;
  if (!integer(underpaidCents) || underpaidCents !== under) return unknown;
  return { status: "succeeded", result: { month, ordersChecked, overpaidCents, underpaidCents, exceptions: rows } };
}

/** One approved report per handle. On return, restore the same ID and month and call confirm(). */
export function orderReport(id: string, month: string) {
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) ||
      typeof month !== "string" || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TypeError("Expected a report ID and a YYYY-MM month.");
  }
  const body = JSON.stringify({ id, input: { month } });
  let readOnly = false;

  async function send(save: boolean, signal?: AbortSignal): Promise<ReportState> {
    signal?.throwIfAborted();
    if (save && readOnly) throw new Error("Use confirm() to check this report.");
    readOnly = true; // Before awaiting. Even a lost reply can follow a committed save.
    try {
      const response = await fetch(save ? reportPath : reportPath + "/requests/confirm", {
        method: "POST", headers: { "content-type": "application/json" }, body,
        mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error", signal: signal ?? null,
      });
      signal?.throwIfAborted();
      if (response.redirected || !/^application\/json\s*(;|$)/i.test(response.headers.get("content-type") ?? "")) return unknown;
      const reply: unknown = await response.json();
      signal?.throwIfAborted();
      if (!record(reply)) return unknown;
      const { status, headers } = response;
      if (response.ok) {
        // A proxy may expand Location. Compare the exact receipt without following it.
        const receipt = headers.get("location");
        const path = reportPath + "/" + id;
        const origin = globalThis.location?.origin;
        if (receipt !== path && (!origin || origin === "null" || receipt !== origin + path)) return unknown;
      }
      if (status === 202 && reply["status"] === "pending") return { status: "pending", retryAfter: headers.get("retry-after") };
      if (status === 200 && reply["status"] === "succeeded") return finished(reply["result"], month);
      if (status === 200 && reply["status"] === "failed") return { status: "failed" };
      if (status === 404 && reply["status"] === "missing") return { status: "missing" };
      if (status === 409 && reply["status"] === "conflict") return { status: "conflict" };
      if (rejected[status] && reply["error"] === rejected[status]) return { status: "rejected", code: status };
    } catch {
      signal?.throwIfAborted();
    }
    return unknown;
  }

  return {
    saveOnce: (signal?: AbortSignal) => send(true, signal),
    confirm: (signal?: AbortSignal) => send(false, signal),
  };
}
