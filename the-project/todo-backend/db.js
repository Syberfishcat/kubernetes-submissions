import pg from "pg";

const INITIAL_TODOS = [
  "Learn Kubernetes basics",
  "Deploy application to cluster",
  "Configure persistent volumes",
];

export const database = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Give up after 2 seconds, so the readiness check answers before the probe times out
  connectionTimeoutMillis: 2000,
});

// Without this, losing the database connection would crash the whole app
database.on("error", (error) => {
  console.log(`Lost connection to the database: ${error.message}`);
});

export async function createTableIfMissing() {
  await database.query(
    "CREATE TABLE IF NOT EXISTS todos (id SERIAL PRIMARY KEY, text TEXT NOT NULL)"
  );

  await database.query(
    "ALTER TABLE todos ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT false"
  );

  const result = await database.query("SELECT COUNT(*) AS count FROM todos");
  const tableIsEmpty = Number(result.rows[0].count) === 0;

  if (tableIsEmpty) {
    for (const text of INITIAL_TODOS) {
      await database.query("INSERT INTO todos (text) VALUES ($1)", [text]);
    }
  }
}
