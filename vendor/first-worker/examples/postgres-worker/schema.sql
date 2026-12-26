-- Install once in a fresh PostgreSQL 17 UTF-8 database or unused schema name.
-- Keep this table private. Use one fixed report implementation for its lifetime.
BEGIN;
CREATE SCHEMA primitive_reports;

CREATE TABLE primitive_reports.jobs (
  owner text COLLATE "C" NOT NULL CHECK (octet_length(owner) BETWEEN 1 AND 256),
  id text COLLATE "C" NOT NULL CHECK (id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  -- Preserve compact JSON exactly. Even a JSON null result is four bytes of text.
  input text NOT NULL CHECK (octet_length(input) <= 262144 AND input IS JSON WITH UNIQUE KEYS),
  status text COLLATE "C" NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  result text CHECK (result IS NULL OR (octet_length(result) <= 65536 AND result IS JSON WITH UNIQUE KEYS)),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  claim_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner, id),
  CHECK ((status = 'succeeded') = (result IS NOT NULL)),
  CHECK ((claim_token IS NULL) = (lease_until IS NULL)),
  CHECK (claim_token IS NULL OR (status = 'pending' AND attempts > 0)),
  CHECK (status <> 'pending' OR attempts < 3 OR claim_token IS NOT NULL)
);

CREATE INDEX jobs_pending ON primitive_reports.jobs (created_at, owner, id)
  WHERE status = 'pending';
COMMIT;
