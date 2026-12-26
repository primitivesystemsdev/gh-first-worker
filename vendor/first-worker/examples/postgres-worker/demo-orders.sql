-- Synthetic data for report.mts. Run once, after the primitive_reports schema exists.
-- A second run fails at CREATE TABLE and changes nothing.
BEGIN;

CREATE TABLE primitive_reports.demo_orders (
  owner text NOT NULL,
  order_id text NOT NULL,
  ordered_on date NOT NULL,
  total_cents integer NOT NULL CHECK (total_cents >= 0),
  charge_cents integer[] NOT NULL
    CHECK (0 < ALL (charge_cents) AND array_position(charge_cents, NULL) IS NULL),
  refunded_cents integer NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  PRIMARY KEY (owner, order_id)
);

CREATE INDEX demo_orders_owner_date ON primitive_reports.demo_orders (owner, ordered_on);

-- Both accounts use some of the same order IDs, so a missing owner filter shows up.
INSERT INTO primitive_reports.demo_orders
  (owner, order_id, ordered_on, total_cents, charge_cents, refunded_cents)
VALUES
  ('demo-alice', 'order-1001', '2026-11-01', 4200, '{4200}',      0),    -- correct, first day
  ('demo-alice', 'order-1002', '2026-11-09', 2599, '{2599,2599}', 0),    -- charged twice
  ('demo-alice', 'order-1003', '2026-11-14', 6000, '{3000,3000}', 0),    -- correct, two installments
  ('demo-alice', 'order-1004', '2026-11-18', 1850, '{1850,1850}', 1850), -- correct, duplicate refunded
  ('demo-alice', 'order-1005', '2026-11-30', 7500, '{5000}',      0),    -- 2500 missing, last day
  ('demo-alice', 'order-1006', '2026-10-31', 3100, '{3100,3100}', 0),    -- October
  ('demo-alice', 'order-1007', '2026-12-01',  990, '{1090}',      0),    -- December, 100 too much
  ('demo-bob',   'order-1001', '2026-11-05', 1200, '{1200}',      0),    -- correct
  ('demo-bob',   'order-1002', '2026-11-21', 4800, '{5300}',      0),    -- 500 too much
  ('demo-bob',   'order-1003', '2026-12-03', 2000, '{2000}',      0);    -- December, correct

COMMIT;
