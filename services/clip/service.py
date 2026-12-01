import hmac
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL_VERSION = "clip-vit-b32-3d74acf9-equista-v1"
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_TEXT_BYTES = 2048


class HttpError(Exception):
    def __init__(self, status):
        self.status = status


def authorize(header, token):
    return hmac.compare_digest((header or "").encode(), ("Bearer " + token).encode())


def embed(model, path, version, content_type, body):
    if version != MODEL_VERSION:
        raise HttpError(409)
    if path == "/v1/text":
        if content_type != "application/json" or len(body) > MAX_TEXT_BYTES:
            raise HttpError(400)
        try:
            data = json.loads(body)
        except (UnicodeError, ValueError):
            raise HttpError(400) from None
        if not isinstance(data, dict) or set(data) != {"text"}:
            raise HttpError(400)
        text = data["text"]
        if not isinstance(text, str) or not text.strip() or len(text) > 512:
            raise HttpError(400)
        embedding = model.text(text)
    elif path == "/v1/image":
        if content_type != "image/webp" or not 1 <= len(body) <= MAX_IMAGE_BYTES:
            raise HttpError(400)
        try:
            embedding = model.image(body)
        except ValueError:
            raise HttpError(400) from None
    else:
        raise HttpError(404)
    return {"modelVersion": MODEL_VERSION, "embedding": embedding}


def handler_for(model, token):
    capacity = threading.BoundedSemaphore(1)

    class ClipHandler(BaseHTTPRequestHandler):
        def setup(self):
            self.request.settimeout(10)
            super().setup()

        def log_message(self, *_args):
            return

        def reply(self, status, result=None):
            payload = b"" if result is None else json.dumps(result, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if payload:
                self.wfile.write(payload)

        def do_GET(self):
            self.reply(204 if self.path == "/health" else 404)

        def do_POST(self):
            if not authorize(self.headers.get("Authorization"), token):
                self.reply(401)
                return
            if self.path not in ("/v1/text", "/v1/image"):
                self.reply(404)
                return
            maximum = MAX_TEXT_BYTES if self.path == "/v1/text" else MAX_IMAGE_BYTES
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if length <= 0 or self.headers.get("Transfer-Encoding"):
                self.reply(400)
                return
            if length > maximum:
                self.reply(413)
                return
            if not capacity.acquire(blocking=False):
                self.reply(429)
                return
            try:
                body = self.rfile.read(length)
                if len(body) != length:
                    raise HttpError(400)
                result = embed(
                    model, self.path, self.headers.get("X-CLIP-Model-Version"),
                    self.headers.get("Content-Type"), body,
                )
            except HttpError as error:
                self.reply(error.status)
                return
            except Exception:
                self.reply(503)
                return
            finally:
                capacity.release()
            self.reply(200, result)

    return ClipHandler


if __name__ == "__main__":
    from model import ClipModel

    secret = os.environ.get("CLIP_TOKEN")
    if not secret or len(secret.encode()) < 32:
        raise SystemExit("CLIP_TOKEN must be at least 32 bytes")
    port = int(os.environ.get("PORT", "8080"))
    with ThreadingHTTPServer(("0.0.0.0", port), handler_for(ClipModel(), secret)) as server:
        server.serve_forever()
