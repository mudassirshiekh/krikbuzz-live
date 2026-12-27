// Only the holder of a PostgreSQL session advisory lock runs the simulator, so a
// second server process cannot generate duplicate deliveries.
import pg from 'pg';

export function runAsLeader({ databaseUrl, start, retryMs = 5000, logger = console }) {
  let client;
  let stopWork;
  let timer;
  let closed = false;

  const release = () => {
    stopWork?.();
    stopWork = undefined;
    client?.end().catch(() => {});
    client = undefined;
  };

  const retry = () => {
    if (!closed) timer = setTimeout(attempt, retryMs);
  };

  async function attempt() {
    try {
      client = new pg.Client({ connectionString: databaseUrl });
      client.on('error', (error) => {
        logger.error('Leader connection lost:', error.message);
        release();
        retry();
      });
      await client.connect();
      // Advisory locks are per database, so the test database never contends with this one.
      const { rows } = await client.query(
        "SELECT pg_try_advisory_lock(hashtext('krikbuzz-simulator')) AS locked",
      );
      if (!rows[0].locked) {
        release();
        return retry();
      }
      logger.log('Simulator leadership acquired');
      stopWork = start();
    } catch (error) {
      logger.error('Leader election failed:', error.message);
      release();
      retry();
    }
  }

  attempt();
  return () => {
    closed = true;
    clearTimeout(timer);
    release();
  };
}
