import { useEffect, useState } from "react";
import SystemFailure from "./SystemFailure.jsx";

// The backend checks this too: this limit is only here to help the user
const TODO_MAX_LENGTH = 140;

export default function App() {
  const [todos, setTodos] = useState([]);
  const [newTodo, setNewTodo] = useState("");
  const [isBroken, setIsBroken] = useState(false);

  // Runs once, when the page opens
  useEffect(() => {
    loadTodos();
  }, []);

  async function loadTodos() {
    const response = await fetch("/api/todos");
    if (!response.ok) {
      setIsBroken(true);
      return;
    }
    setTodos(await response.json());
  }

  async function handleSubmit(event) {
    event.preventDefault(); // don't reload the page

    const response = await fetch("/api/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ todo: newTodo }),
    });

    if (response.status >= 500) {
      setIsBroken(true);
      return;
    }
    if (!response.ok) {
      const body = await response.json();
      alert(body.error);
      return;
    }

    setNewTodo("");
    loadTodos();
  }

  async function markDone(id) {
    const response = await fetch(`/api/todos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json"},
      body: JSON.stringify({ done: true }),
    });

    if(response.status >= 500) {
      setIsBroken(true);
      return;
    }

    loadTodos();
  }

  async function breakTheApp() {
    await fetch("/api/break", { method: "POST" });
    setIsBroken(true);
  }

  if (isBroken) {
    return <SystemFailure />;
  }

  return (
    <>
      <h1>Todo App</h1>
      <img src="/api/image" alt="Random picture" />

      <form onSubmit={handleSubmit}>
        <input
          value={newTodo}
          onChange={(event) => setNewTodo(event.target.value)}
          maxLength={TODO_MAX_LENGTH}
          placeholder={`Enter a new todo (max ${TODO_MAX_LENGTH} characters)`}
        />
        <button type="submit">Send</button>
      </form>

      <h2>Todos</h2>
      <ul>
        {todos.map((todo) => (
          <li key={todo.id} className={todo.done ? "done": ""}>
            <span>{todo.text}</span>
            {todo.done ? (
              <strong>Done</strong>
            ): (
              <button onClick={() => markDone(todo.id)}>Mark done</button>
            )}
          </li>
        ))}
      </ul>

      <button className="danger" onClick={breakTheApp}>
        break the app
      </button>
      <p>DevOps with Kubernetes 2026</p>
    </>
  );
}
