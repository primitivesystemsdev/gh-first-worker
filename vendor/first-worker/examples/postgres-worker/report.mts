// Month-end check: which orders were paid the wrong amount?
// Replace the query and explain() with your own report. Keep it read-only: a retry runs it again.
import type { Pool } from "pg";
import { isReportInput } from "./input.mjs";

type Order = {
  order_id: string;
  total_cents: number;
  charge_cents: number[];
  refunded_cents: number;
};

// Filter by owner in every query. Dates stay in SQL, so the server's time zone cannot move an order.
const ordersInMonth = `
  SELECT order_id, total_cents, charge_cents, refunded_cents
  FROM primitive_reports.demo_orders
  WHERE owner = $1
    AND ordered_on >= $2::date
    AND ordered_on < ($2::date + interval '1 month')::date
  ORDER BY order_id COLLATE "C"`;

/** key.owner comes from the signed-in account, never from input. */
export async function buildReport(pool: Pool, input: unknown, key: { owner: string; id: string }) {
  if (!isReportInput(input)) throw new Error('Expected a month in YYYY-MM format.');
  const { month } = input;
  const { rows } = await pool.query<Order>(ordersInMonth, [key.owner, `${month}-01`]);
  const exceptions = rows.flatMap(explain);

  return {
    month, // Format for the reader's locale in your UI.
    ordersChecked: rows.length,
    overpaidCents: exceptions.reduce((sum, e) => sum + Math.max(e.differenceCents, 0), 0),
    underpaidCents: exceptions.reduce((sum, e) => sum + Math.max(-e.differenceCents, 0), 0),
    exceptions,
  };
}

// Return nothing for a correct order. Equal installments and refunded duplicates are correct.
function explain(order: Order) {
  const charged = order.charge_cents.reduce((sum, cents) => sum + cents, 0);
  const differenceCents = charged - order.refunded_cents - order.total_cents;
  if (differenceCents === 0) return [];

  // The excess matches a charge that appears more than once.
  const duplicate = order.charge_cents.filter((cents) => cents === differenceCents).length > 1;
  const problem = differenceCents < 0 ? "underpaid" : duplicate ? "possible_duplicate" : "overcharged";
  return [{ orderId: order.order_id, problem, differenceCents }];
}
