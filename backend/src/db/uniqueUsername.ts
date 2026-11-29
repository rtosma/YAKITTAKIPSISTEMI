import { PoolClient } from 'pg';

/**
 * `users.username` tüm tenant'lar genelinde UNIQUE — taban ad doluysa artan
 * sayısal sonek eklenir (gebze, gebze1, gebze2 …).
 */
export async function findAvailableUsername(client: PoolClient, base: string): Promise<string> {
  let username = base;
  let suffix = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await client.query('SELECT 1 FROM users WHERE username = $1', [username]);
    if (existing.rows.length === 0) return username;
    username = `${base}${suffix++}`;
  }
}
