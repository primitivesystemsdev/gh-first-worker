// Structural subset of pg.Pool. Use the primary and autocommit each statement.
export interface QueryPool {
  query(text: string, values?: (string | null)[]): Promise<{ rows: unknown[] }>;
}

export type ReportKey = { owner: string; id: string };
export type ReportJob = ReportKey & { input: unknown };
export type ReportStatus =
  | { status: "missing" }
  | { status: "pending" }
  | { status: "succeeded"; result: unknown }
  | { status: "failed" };
export type ReportReply = ReportStatus | { status: "conflict" };

/** Reusing a key with different JSON returns conflict, even after completion. */
export function submit(pool: QueryPool, job: ReportJob): Promise<ReportReply>;
/** Read-only recovery after an uncertain save. Supply the same owner, ID and input. */
export function confirm(pool: QueryPool, job: ReportJob): Promise<ReportReply>;
/** Only use an ID after confirming the input or observing a successful save. */
export function status(pool: QueryPool, key: ReportKey): Promise<ReportStatus>;

/** Validate your report's input shape before submitting. The calculation can repeat. */
export function workOne<Input>(
  pool: QueryPool,
  calculate: (input: Input, key: ReportKey) => unknown,
): Promise<{ status: "idle" | "pending" | "succeeded" | "failed" | "lost" }>;
