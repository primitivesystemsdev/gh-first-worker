import { slowRequests } from "./report.mts";

// For sample.json, only requests 2 and 4 took more than 200 ms.
// Keep the expected answer independent of the calculation.
export async function checkReport(times: number[]) {
  const csv = await slowRequests(times);
  if (csv !== "request,ms\n2,225\n4,335\n") throw new Error("Unexpected report");
  return true;
}
