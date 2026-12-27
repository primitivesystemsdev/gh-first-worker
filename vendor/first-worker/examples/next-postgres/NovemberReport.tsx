"use client";

import { useRef, useState } from "react";
import { orderReport, type ReportState } from "../lib/order-report";

type Props = { viewKey: string | null; demoStartFor?: string };

/**
 * Lost the reply? Return as the same user and choose Check report.
 * <NovemberReport viewKey={viewKey} /> only checks next-november for 2026-11.
 * Use a non-secret key that changes with the session or account, or null
 * without access. The server must authorize every request.
 *
 * Fresh local demo only. In postgres-worker/server/README.md stop after
 * demo-orders.sql. The CLI submit, confirm and status use a different ID
 * (november). With an empty queue and the test account mapped to demo-alice,
 * render <NovemberReport viewKey={viewKey} demoStartFor="demo-alice-view" />.
 * Set that literal to the test user's exact view key. Never pass the current
 * viewer dynamically to demoStartFor. Tick the box and click Start report once.
 * Return without demoStartFor to check. If this is the only pending job, run
 * node demo.mjs work once in postgres-worker/server, then check again after 2s.
 */
export function NovemberReport({ viewKey, demoStartFor }: Props) {
  const [used, setUsed] = useState(false);
  if (!viewKey?.trim()) return null;
  const offer = demoStartFor === viewKey;
  // Drop old consent and late replies when the viewer or demo permission changes.
  return <Report key={`${offer}:${viewKey}`} canStart={offer && !used} onUse={() => setUsed(true)} />;
}

function describe(reply: ReportState) {
  switch (reply.status) {
    case "succeeded": return `${reply.result.ordersChecked} checked, ${reply.result.exceptions.length} to review`;
    case "rejected":
      if (reply.code === 401) return "Rejected (401). Sign in to the original account.";
      if (reply.code === 403) return "Rejected (403). Check permissions and the trusted origin.";
      return `Rejected (${reply.code}). Check the request and allowed month.`;
    case "pending": return "Pending. Check again later.";
    case "missing": return "No matching request. Check the original account and database.";
    case "conflict": return "This ID already has different input. Find the original request.";
    case "failed": return "Report failed. Stop and investigate the worker.";
    case "unknown": return "Could not confirm. Check the same request again later.";
  }
}

function Report({ canStart, onUse }: { canStart: boolean; onUse: () => void }) {
  const [report] = useState(() => orderReport("next-november", "2026-11"));
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState<string | null>("");
  const busy = useRef(false);
  const start = canStart && consent;

  async function click() {
    if (busy.current) return;
    busy.current = true;
    onUse(); // Either action closes the demo offer.
    setMessage(null);
    try {
      const reply = await (start ? report.saveOnce() : report.confirm());
      // Hide only a successful save reply for this exercise.
      const hide = start && (reply.status === "pending" || reply.status === "succeeded");
      setMessage(hide ? "Save reply hidden. Check the original request." : describe(reply));
    } catch {
      setMessage(describe({ status: "unknown" }));
    } finally {
      busy.current = false;
    }
  }

  return <section aria-label="November report">
    {canStart && <label>
      <input type="checkbox" autoComplete="off" checked={consent}
        onChange={event => setConsent(event.currentTarget.checked)}
        onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />{" "}
      Save one new report on this empty demo queue
    </label>}{" "}
    <button type="button" disabled={message === null} onClick={click}>
      {start ? "Start report" : "Check report"}
    </button>{" "}
    <output>{message ?? "Waiting for a reply…"}</output>
  </section>;
}
