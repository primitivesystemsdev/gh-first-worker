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
  checkRows(rows);
  const exceptions = rows.flatMap(explain);
  const overpaidCents = exceptions.reduce((sum, e) => sum + Math.max(e.differenceCents, 0), 0);
  const underpaidCents = exceptions.reduce((sum, e) => sum + Math.max(-e.differenceCents, 0), 0);
  checkTotals(overpaidCents, underpaidCents);
  return { month, ordersChecked: rows.length, overpaidCents, underpaidCents, exceptions };
}

const pageSize = 1000;
const maxResultBytes = 65536; // The queue's limit for a saved result.

// A null cursor starts the month, because an empty order_id is valid and sorts first.
// If pages are slow, index (owner, order_id COLLATE "C"). The primary key may use another collation.
const closedMonthPage = `
  SELECT order_id, total_cents, charge_cents, refunded_cents
  FROM primitive_reports.demo_orders
  WHERE owner = $1
    AND ordered_on >= $2::date
    AND ordered_on < ($2::date + interval '1 month')::date
    AND ($3::text IS NULL OR order_id COLLATE "C" > $3::text)
  ORDER BY order_id COLLATE "C"
  LIMIT $4`;

/**
 * The same report for a large month, read one page at a time.
 *
 * Only use this once the month's rows are final. Each page is a separate query with its own
 * snapshot, so an order added behind the cursor would be missed, and edits between pages would
 * mix old and new amounts in one total. This function cannot detect that. Use buildReport for a
 * month that can still change: its single query sees one snapshot.
 *
 * Aborting key.signal stops the report after the current query, not during it.
 */
export async function buildClosedMonth(
  pool: Pool, input: unknown, key: { owner: string; id: string; signal: AbortSignal },
) {
  if (!isReportInput(input)) throw new Error('Expected a month in YYYY-MM format.');
  key.signal.throwIfAborted();
  const { month } = input;
  const exceptions: ReturnType<typeof explain> = [];
  let ordersChecked = 0, overpaidCents = 0, underpaidCents = 0, exceptionBytes = 0;
  let after: string | null = null;
  let rows: Order[];

  do {
    ({ rows } = await pool.query<Order>(closedMonthPage, [key.owner, `${month}-01`, after, pageSize]));
    key.signal.throwIfAborted();
    checkRows(rows);

    for (const order of rows) {
      // In a UTF-8 database, "C" compares bytes. JavaScript's < can order the same strings differently.
      if (after !== null && Buffer.compare(Buffer.from(order.order_id), Buffer.from(after)) <= 0) {
        throw new Error("Order pages did not move forward.");
      }
      after = order.order_id;
      ordersChecked++;

      for (const exception of explain(order)) {
        overpaidCents += Math.max(exception.differenceCents, 0);
        underpaidCents += Math.max(-exception.differenceCents, 0);
        checkTotals(overpaidCents, underpaidCents);
        // Stop here instead of collecting exceptions that can never be saved.
        exceptionBytes += Buffer.byteLength(JSON.stringify(exception)) + 1;
        if (exceptionBytes > maxResultBytes) throw tooLarge();
        exceptions.push(exception);
      }
    }
  } while (rows.length === pageSize);

  const result = { month, ordersChecked, overpaidCents, underpaidCents, exceptions };
  if (Buffer.byteLength(JSON.stringify(result)) > maxResultBytes) throw tooLarge();
  return result;
}

function tooLarge() {
  return new Error("Too many exceptions: the report is over 64 KiB.");
}

// query<Order> does not validate driver output. In particular, pg returns bigint[] as strings.
function checkRows(rows: Order[]) {
  if (!Array.isArray(rows)) throw new Error("Expected an array of orders.");
  for (const order of rows) {
    if (typeof order?.order_id !== "string") throw new Error("Expected a text order ID.");
    if (!Array.isArray(order.charge_cents)) throw new Error("Expected an array of charges.");
    checkAmounts(order);
  }
}

// Bound the sum of all amounts so every step in explain() stays exact.
function checkAmounts(order: Order) {
  let sum = 0;
  function add(cents: number) {
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("Expected amounts in whole, non-negative cents.");
    sum += cents;
    if (!Number.isSafeInteger(sum)) throw new Error("An order's amounts are too large to add exactly.");
  }
  add(order.total_cents);
  add(order.refunded_cents);
  for (const cents of order.charge_cents) {
    if (cents === 0) throw new Error("Expected positive charges in whole cents.");
    add(cents);
  }
}

function checkTotals(overpaid: number, underpaid: number) {
  if (!Number.isSafeInteger(overpaid) || !Number.isSafeInteger(underpaid)) {
    throw new Error("The month's total is too large to add exactly.");
  }
}

// Return nothing for a correct order. Equal installments and refunded duplicates are correct.
function explain(order: Order) {
  const charged = order.charge_cents.reduce((sum, cents) => sum + cents, 0);
  const differenceCents = charged - order.refunded_cents - order.total_cents;
  if (differenceCents === 0) return [];
  if (!order.order_id) throw new Error("An order with a problem has an empty ID.");

  // The excess matches a charge that appears more than once.
  const duplicate = order.charge_cents.filter((cents) => cents === differenceCents).length > 1;
  const problem = differenceCents < 0 ? "underpaid" : duplicate ? "possible_duplicate" : "overcharged";
  return [{ orderId: order.order_id, problem, differenceCents }];
}
