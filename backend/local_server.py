"""Local HTTP development server bridging requests directly into the AWS Lambda handler."""

from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

# Ensure backend/ is on sys.path so `src.*` imports match AWS Lambda CodeUri packaging
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.handlers.api_handler import lambda_handler  # noqa: E402


class LambdaBridgeHandler(BaseHTTPRequestHandler):
    """Forwards HTTP requests to `api_handler.lambda_handler` in API Gateway v2 format."""

    def _dispatch(self) -> None:
        parsed = urlparse(self.path)
        content_len = int(self.headers.get("Content-Length", "0") or "0")
        raw_body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else ""
        query_params = {k: v[0] for k, v in parse_qs(parsed.query).items() if v}

        event = {
            "rawPath": parsed.path,
            "queryStringParameters": query_params,
            "requestContext": {"http": {"method": self.command}},
            "body": raw_body,
        }
        result = lambda_handler(event, None)
        status = int(result.get("statusCode", 200))
        headers = result.get("headers", {})
        body_bytes = (result.get("body") or "{}").encode("utf-8")

        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body_bytes)))
        self.end_headers()
        self.wfile.write(body_bytes)

    def do_GET(self) -> None:
        self._dispatch()

    def do_POST(self) -> None:
        self._dispatch()

    def do_PUT(self) -> None:
        self._dispatch()

    def do_PATCH(self) -> None:
        self._dispatch()

    def do_DELETE(self) -> None:
        self._dispatch()

    def do_OPTIONS(self) -> None:
        self._dispatch()

    def log_message(self, format: str, *args: object) -> None:  # noqa: A003
        sys.stdout.write(f"[FogMode API] {self.address_string()} - {format % args}\n")


def main() -> None:
    port = int(os.getenv("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), LambdaBridgeHandler)
    print(json.dumps({"status": "listening", "url": f"http://127.0.0.1:{port}", "backend": "local"}))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
