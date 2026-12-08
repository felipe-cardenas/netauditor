"""Comando `netauditor`: levanta la app web local."""
import argparse
import sys
import threading
import webbrowser
from pathlib import Path

import uvicorn

import netauditor
from netauditor.api.app import create_app
from netauditor.settings import get_data_dir

_LOOPBACK = ("127.0.0.1", "localhost", "::1")
STATIC_DIR = Path(netauditor.__file__).parent / "static"


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="netauditor", description="NetAuditor: auditor de redes local.")
    p.add_argument("--host", default="127.0.0.1", help="Direccion de escucha (por defecto 127.0.0.1).")
    p.add_argument("--port", type=int, default=8765, help="Puerto (por defecto 8765).")
    p.add_argument("--no-browser", action="store_true", help="No abrir el navegador al iniciar.")
    p.add_argument("--data-dir", type=Path, default=None, help="Carpeta de datos del usuario.")
    return p


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    host = args.host.strip().strip("[]").lower()
    data_dir: Path = args.data_dir if args.data_dir is not None else get_data_dir()
    data_dir.mkdir(parents=True, exist_ok=True)

    allowed_hosts: list[str] | None = None
    if host not in _LOOPBACK:
        print(
            f"ADVERTENCIA: el servidor quedara accesible desde la red ({host}:{args.port}). "
            "NetAuditor no tiene autenticacion; usalo solo en redes de confianza.",
            file=sys.stderr,
        )
        allowed_hosts = ["*"]

    has_ui = (STATIC_DIR / "index.html").is_file()
    if not has_ui:
        print(
            "Interfaz web no compilada: ejecuta `npm run build:embed` en frontend/ (se sirve solo la API).",
            file=sys.stderr,
        )
    app = create_app(
        data_dir=data_dir,
        static_dir=STATIC_DIR if has_ui else None,
        allowed_hosts=allowed_hosts,
    )

    timer: threading.Timer | None = None
    if not args.no_browser:
        shown = f"[{host}]" if ":" in host else host
        url = f"http://{shown}:{args.port}"
        timer = threading.Timer(1.0, lambda: webbrowser.open(url))
        timer.daemon = True
        timer.start()

    try:
        uvicorn.run(app, host=host, port=args.port)
    except OSError as exc:
        print(f"No se pudo iniciar el servidor en {host}:{args.port}: {exc}", file=sys.stderr)
        return 1
    finally:
        if timer is not None:
            timer.cancel()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
