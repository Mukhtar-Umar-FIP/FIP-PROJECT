"""Request-size limit, enforced before a body is buffered or spooled to disk.

FastAPI parses multipart uploads into temporary files *before* a route runs,
so a per-route size check alone would still let a huge upload fill the disk.
This middleware refuses oversized requests up front (from Content-Length) and
stops streaming bodies that grow past the limit.
"""

import json

from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

TOO_LARGE = "The request is too large."


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int, message: str = TOO_LARGE) -> None:
        self.app = app
        self.max_bytes = max_bytes
        self.message = message

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        declared = dict(scope.get("headers") or []).get(b"content-length")
        if declared is not None:
            try:
                too_large = int(declared) > self.max_bytes
            except ValueError:
                await _reject(send, 400, "invalid_request", "Invalid Content-Length header.")
                return
            if too_large:
                await _reject(send, 413, "file_too_large", self.message)
                return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    raise HTTPException(413, self.message)
            return message

        await self.app(scope, limited_receive, send)


async def _reject(send: Send, status: int, code: str, detail: str) -> None:
    body = json.dumps({"detail": detail, "code": code}).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
        }
    )
    await send({"type": "http.response.body", "body": body})
