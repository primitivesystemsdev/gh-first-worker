// app/reports/[[...path]]/route.ts
import { authorizedReportOwner, pool, reportOrigin } from "../../../lib/report-access";
import { handleReportRequest } from "../../../postgres-worker/server/route.mjs";

export const runtime = "nodejs";

async function reports(request: Request) {
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (!origin || origin === "null" || origin !== reportOrigin) {
      return Response.json({ error: "forbidden" }, {
        status: 403, headers: { "cache-control": "no-store" },
      });
    }
  }

  // Recheck the session and access on every request, including status reads.
  let owner: string | null;
  try {
    owner = await authorizedReportOwner();
  } catch {
    return Response.json({ status: "unknown" }, {
      status: 503, headers: { "cache-control": "no-store" },
    });
  }
  // Keep the original bytes. The handler checks size, duplicate keys and month.
  return handleReportRequest(request, owner, pool);
}

export { reports as GET, reports as POST };
