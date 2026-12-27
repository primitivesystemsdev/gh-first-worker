// src/routes/reports.$.ts
import { createFileRoute } from "@tanstack/react-router";
import { handleReportRequest } from "../../postgres-worker/server/route.mjs";
import { authorizedReportOwner, pool, reportOrigin } from "../lib/report-access.server";

export const Route = createFileRoute("/reports/$")({
  server: { handlers: { GET: report, POST: report } },
});

async function report({ request }: { request: Request }) {
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (!origin || origin === "null" || origin !== reportOrigin) {
      return Response.json({ error: "forbidden" }, {
        status: 403, headers: { "cache-control": "no-store" },
      });
    }
  }

  // Authenticate both writes and reads. Leave the original body for validation.
  let owner: string | null;
  try {
    owner = await authorizedReportOwner(request);
  } catch {
    return Response.json({ status: "unknown" }, {
      status: 503, headers: { "cache-control": "no-store" },
    });
  }
  return handleReportRequest(request, owner, pool);
}
