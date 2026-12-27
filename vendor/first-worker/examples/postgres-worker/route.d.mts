import type { Pool } from "pg";

/** Supply the original, unread request and a stable owner ID from server authentication. */
export function handleReportRequest(
  request: Request,
  owner: string | null | undefined,
  pool: Pool,
  reports?: "/reports" | "/api/reports",
): Promise<Response>;
