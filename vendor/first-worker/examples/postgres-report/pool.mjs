// Disposable local demo only. pg@8.23.1 opens connections on first use.
import { Pool } from "pg";

const { PGHOST: host, PGDATABASE: database, PGPORT: port = "5432" } = process.env;
const local = host === "127.0.0.1" || host === "::1" || (host?.startsWith("/") && !host.includes(","));
if (database !== "primitive_worker_demo" || !local ||
    !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535 ||
    process.env.PGHOSTADDR || process.env.PGSERVICE || process.env.NODE_PG_FORCE_NATIVE) {
  throw new Error("Use a local socket directory or loopback IP and the disposable primitive_worker_demo database.");
}

export const pool = new Pool({
  host, database, port: Number(port), max: 1,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 120_000,
  query_timeout: 130_000,
  options: "-c transaction_timeout=150s",
  // pg awaits this check on every new connection before the first queue query.
  async onConnect(client) {
    const { rows: [server] } = await client.query(
      "SELECT pg_catalog.current_database() AS db, pg_catalog.current_setting('server_version_num') AS version",
    );
    if (server?.db !== database || !/^17\d{4}$/.test(server.version)) {
      throw new Error("Use the disposable database on PostgreSQL 17.");
    }
  },
});
