// Shown when the backend answers with a server error (5xx)
export default function SystemFailure() {
  return (
    <div className="failure">
      <h1>System Failure</h1>
      <p>The Todo App is currently unhealthy. Please wait for recovery.</p>
    </div>
  );
}
