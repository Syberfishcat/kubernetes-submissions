import os
import time
from http.server import HTTPServer, BaseHTTPRequestHandler

import psycopg

DATABASE_URL = os.environ["DATABASE_URL"]


def db():
    return psycopg.connect(DATABASE_URL, autocommit=True, connect_timeout=2)

def init_db():
    with db() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS counter (value INT NOT NULL)")
        if conn.execute("SELECT COUNT(*) FROM counter").fetchone()[0] == 0:
            conn.execute("INSERT INTO counter VALUES (0)")


class PingHandler(BaseHTTPRequestHandler):
    def respond(self, body, status=200):
        body = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            with db() as conn:
                count = conn.execute("SELECT value FROM counter").fetchone()[0]
                conn.execute("UPDATE counter SET value = value + 1")
            self.respond(f"pong {count}")
        elif self.path == "/pings":
            with db() as conn:
                count = conn.execute("SELECT value FROM counter").fetchone()[0]
            self.respond(str(count))
        elif self.path == "/healthz":
            try:
                init_db()
                self.respond("ok")
            except Exception as e:
                print(f"Health check failed: {e}", flush=True)
                self.respond("database not reachable", 500)
        else:
            self.send_error(404, "Not Found")


port = int(os.environ.get("PORT", "3000"))
print(f"Server started in port {port}", flush=True)
HTTPServer(("0.0.0.0", port), PingHandler).serve_forever()