// Use a dedicated pg 8.23.1 pool with finite connection and query timeouts.
// Trust the report code and its SQL. Scope each read to the claimed owner.
// READ ONLY protects ordinary tables. It cannot enforce tenant access or stop JS.
export async function readReport(pool, build, input, key) {
  const { owner, id } = key;
  const client = await pool.connect();
  let disconnected = false;
  let closed = false;
  let tail = Promise.resolve();

  // A checked-out connection can fail between statements, too.
  const onError = () => { disconnected = true; };
  client.on("error", onError);

  function requireState(state) {
    if (disconnected || client.getTransactionStatus() !== state) {
      throw new Error("Unexpected report transaction state.");
    }
  }

  function query(text, values = []) {
    // Serialize even Promise.all on this one snapshot. A rejected read poisons
    // the chain even if the report catches its own copy of the rejection.
    tail = tail.then(async () => {
      if (closed) throw new Error("Report has finished.");
      requireState("T");
      if (typeof text !== "string" || text.includes("\0") || !Array.isArray(values)) {
        throw new TypeError("Pass query text and an optional array of values.");
      }
      // Extended protocol admits one statement even without bind parameters.
      const result = await client.query({ text, values, queryMode: "extended" });
      if (closed || result.command !== "SELECT") {
        throw new Error("Await each SELECT before returning the report.");
      }
      requireState("T");
      return result;
    });
    // Observe detached rejections immediately. We still await the original.
    tail.catch(() => {});
    return tail;
  }

  try {
    requireState("I");
    // PostgreSQL 17 starts the transaction timer at BEGIN.
    await client.query("SET transaction_timeout = '150s'");
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await client.query("SET LOCAL statement_timeout = '120s'");
    requireState("T");

    const output = await build(Object.freeze({ query }), { owner, id, input });
    closed = true;
    await tail;
    requireState("T");
    const end = await client.query("COMMIT");
    if (end.command !== "COMMIT") throw new Error("Report transaction did not commit.");
    requireState("I");
    return output;
  } catch (error) {
    closed = true;
    await tail.catch(() => {});
    if (!disconnected && client.getTransactionStatus() !== "I") {
      try { await client.query("ROLLBACK"); } catch { /* Discard below. */ }
    }
    throw error;
  } finally {
    client.off("error", onError);
    client.release(true); // A later report must never inherit this session.
  }
}
