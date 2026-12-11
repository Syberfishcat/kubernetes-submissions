import express from "express";
import { database, createTableIfMissing } from "./db.js";
import { getImage } from "./image.js";
import { connectNats, publishTodo } from "./nats.js";

const PORT = process.env.PORT;
const TODO_MAX_LENGTH = Number(process.env.TODO_MAX_LENGTH);

const app = express();
app.use(express.json());

// ---------------------------------------------------------------------------
// Probes
//
// Two separate checks, because they answer different questions:
//   /livez  -> is this process broken?        failure: Kubernetes restarts the container
//   /readyz -> can it reach the database?     failure: no traffic, but no restart
//                                             (restarting would not fix the database)
// ---------------------------------------------------------------------------

// Set to false by the "break the app" button.
// Only a container restart makes it true again.
let isHealthy = true;

app.get("/livez", (req, res) => {
  if (isHealthy) {
    res.json({ status: "ok" });
  } else {
    res.status(500).json({ status: "broken" });
  }
});

app.get("/readyz", async (req, res) => {
  try {
    await createTableIfMissing();
    res.json({ status: "ok" });
  } catch (error) {
    console.log(`Database not reachable: ${error.message || error.code}`);
    res.status(500).json({ status: "database not reachable" });
  }
});

app.post("/break", (req, res) => {
  isHealthy = false;
  console.log("App broken on purpose");
  res.json({ status: "broken" });
});

// Once broken, every route below stops working
app.use((req, res, next) => {
  if (isHealthy) {
    next();
  } else {
    res.status(500).json({ error: "The app is broken, waiting for a restart" });
  }
});

// ---------------------------------------------------------------------------
// Todos
// ---------------------------------------------------------------------------

// Returns an error message, or null when the todo is fine
function findProblemWithTodo(text) {
  if (typeof text !== "string") {
    return 'Body must be JSON like {"todo": "..."}';
  }
  if (text.length === 0 || text.length > TODO_MAX_LENGTH) {
    return `Todo must be 1-${TODO_MAX_LENGTH} characters`;
  }
  return null;
}

app.get("/todos", async (req, res) => {
  const result = await database.query("SELECT id, text, done FROM todos ORDER BY id");
  res.json(result.rows);
});

// Body: {"todo": "..."}
app.post("/todos", async (req, res) => {
  const todo = req.body?.todo;
  const text = typeof todo === "string" ? todo.trim() : undefined;

  const problem = findProblemWithTodo(text);
  if (problem) {
    console.log(`Rejected todo: ${problem} (${JSON.stringify(req.body)})`);
    return res.status(400).json({ error: problem });
  }

  const result = await database.query(
    "INSERT INTO todos (text) VALUES ($1) RETURNING id, text, done",
    [text]
  );
  console.log(`Created todo: ${text}`);
  publishTodo("created", result.rows[0]);
  res.status(201).json(result.rows[0]);
});

app.put("/todos/:id", async (req, res) => {
  const id = Number(req.params.id);
  const done = req.body?.done;

  if(!Number.isInteger(id) || typeof done !== "boolean") {
    return res.status(400).json({ error: 'Use PUT /todo/<id> with a body like {"done": true}'});
  }

  const result = await database.query(
    "UPDATE todos SET done = $1 WHERE id = $2 RETURNING id, text, done",
    [done, id]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ error: `Todo ${id} not found` });
  }

  console.log(`Updated todo ${id}: done = ${done}`);
  publishTodo("updated", result.rows[0]);
  res.json(result.rows[0]);
});

// ---------------------------------------------------------------------------
// Image
// ---------------------------------------------------------------------------

app.get("/image", async (req, res) => {
  try {
    const image = await getImage();
    res.set("Cache-Control", "no-store").type("image/jpeg").send(image);
  } catch (error) {
    res.status(502).json({ error: `Could not get image: ${error.message}` });
  }
});

// ---------------------------------------------------------------------------
// Errors and startup
// ---------------------------------------------------------------------------

// Any error above (bad JSON, database down, ...) ends up here.
// Answer with JSON like the rest of the API, not Express's HTML error page.
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON" });
  }
  console.log(`Error: ${error.message || error.code}`);
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(PORT, () => {
  console.log(`Server started in port ${PORT}`);
});

// Kubernetes sends SIGTERM before stopping a Pod. Without this, Node ignores it
// and Kubernetes waits 30 seconds before killing the container.
process.on("SIGTERM", () => {
  console.log("Shutting down");
  server.close(() => database.end());
});

connectNats()