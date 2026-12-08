import re
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from netauditor import __version__
from netauditor.api.jobs import JobManager
from netauditor.api.routers import audits, clients, compare, config, dashboard, exports, jobs, rules, summary, topology, xlsx
from netauditor.api.schemas import HealthOut
from netauditor.db.database import Database
from netauditor.db.repository import Repository
from netauditor.i18n import resolve_lang, t
from netauditor.settings import get_data_dir

ALLOWED_HOSTS = ["127.0.0.1", "localhost", "[::1]", "testserver"]
_LOCAL_ORIGIN = re.compile(r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$")
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
_DEFAULT_PORTS = {"http": 80, "https": 443, "ws": 80, "wss": 443}


def _same_origin(origin: str, host: str | None, scheme: str) -> bool:
    """True si el Origin apunta al mismo host:puerto que la cabecera Host de la peticion."""
    if not host:
        return False
    try:
        o = urlsplit(origin)
        h = urlsplit(f"//{host}")
        o_port = o.port or _DEFAULT_PORTS.get(o.scheme)
        h_port = h.port or _DEFAULT_PORTS.get(scheme)
    except ValueError:
        return False
    if o.scheme not in ("http", "https") or o.path or o.username is not None or not o.hostname:
        return False
    return o.hostname == h.hostname and o_port is not None and o_port == h_port


def _origin_allowed(origin: str | None, host: str | None, scheme: str) -> bool:
    return origin is None or bool(_LOCAL_ORIGIN.match(origin)) or _same_origin(origin, host, scheme)


class LocalOriginGuard:
    """Rechaza peticiones mutantes y handshakes WebSocket de otro origen (anti-CSRF).

    Se permiten: sin Origin, Origin loopback (proxy de Vite) u Origin igual al Host.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket"):
            headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
            origin = headers.get("origin")
            guarded = scope["type"] == "websocket" or scope["method"] not in _SAFE_METHODS
            scheme = "https" if scope.get("scheme") in ("https", "wss") else "http"
            if guarded and not _origin_allowed(origin, headers.get("host"), scheme):
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close", "code": 1008})
                else:
                    resp = JSONResponse(
                        {"detail": t("origin_forbidden", resolve_lang(None, headers.get("accept-language")))},
                        status_code=403,
                    )
                    await resp(scope, receive, send)
                return
        await self.app(scope, receive, send)


def create_app(
    data_dir: Path | None = None,
    static_dir: Path | None = None,
    allowed_hosts: list[str] | None = None,
) -> FastAPI:
    resolved_dir = Path(data_dir) if data_dir else get_data_dir()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        resolved_dir.mkdir(parents=True, exist_ok=True)
        Database.reset_instance()
        Database(str(resolved_dir / "auditor.db"))
        Repository().mark_interrupted_audits()  # no hay trabajos vivos al arrancar
        app.state.data_dir = resolved_dir
        app.state.job_manager = JobManager(resolved_dir)
        try:
            yield
        finally:
            app.state.job_manager.shutdown()
            Database.reset_instance()

    app = FastAPI(title="NetAuditor", version=__version__, lifespan=lifespan)
    app.state.data_dir = resolved_dir
    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Sin 'input'/'ctx': pueden contener NaN/inf, que no son JSON serializable.
        detail = [{k: v for k, v in e.items() if k not in ("input", "ctx")} for e in exc.errors()]
        return JSONResponse({"detail": detail}, status_code=422)

    app.add_middleware(LocalOriginGuard)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts if allowed_hosts is not None else ALLOWED_HOSTS)

    @app.get("/api/health", response_model=HealthOut, tags=["health"])
    def health() -> HealthOut:
        return HealthOut(status="ok", version=__version__)

    app.include_router(audits.router)
    app.include_router(clients.router)
    app.include_router(dashboard.router)
    app.include_router(summary.router)
    app.include_router(jobs.router)
    app.include_router(topology.router)
    app.include_router(config.router)
    app.include_router(rules.router)
    app.include_router(compare.router)
    app.include_router(exports.router)
    app.include_router(xlsx.router)

    if static_dir is not None:
        root = Path(static_dir).resolve()

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str) -> FileResponse:
            if full_path == "api" or full_path.startswith("api/"):
                raise HTTPException(status_code=404)
            candidate = (root / full_path).resolve()
            if full_path and candidate.is_file() and candidate.is_relative_to(root):
                return FileResponse(candidate)
            return FileResponse(root / "index.html")

    return app
