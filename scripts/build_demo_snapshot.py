"""Genera los datos de la demo estática (GitHub Pages) con el backend real.

Crea dos auditorías del mismo cliente con el dataset ficticio de examples/demo-dataset
(la primera sin un equipo, como una auditoría anterior), aplica algo de triage y guarda
las respuestas GET de la API en <out>/es.json y <out>/en.json, más los .vdx de topología.
El frontend en modo demo (VITE_DEMO=1) responde con estos archivos en lugar de la API.

    python scripts/build_demo_snapshot.py frontend/dist-demo/demo-data
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
LANGS = ("es", "en")
CLIENTE = "Cliente Demo"


def _builder() -> Any:
    script = ROOT / "examples" / "demo-dataset" / "build_demo_zip.py"
    spec = importlib.util.spec_from_file_location("build_demo_zip", script)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _upload(client: Any, zip_path: Path, nombre: str, descripcion: str) -> int:
    r = client.post(
        "/api/audits",
        data={"nombre": nombre, "cliente": CLIENTE, "descripcion": descripcion},
        files={"file": (zip_path.name, zip_path.read_bytes(), "application/zip")},
    )
    r.raise_for_status()
    job_id = r.json()["job_id"]
    deadline = time.monotonic() + 180
    while True:
        st = client.get(f"/api/jobs/{job_id}").json()
        if st["status"] in ("done", "error", "cancelled"):
            break
        if time.monotonic() > deadline:
            raise SystemExit(f"timeout procesando {zip_path.name}")
        time.sleep(0.2)
    if st["status"] != "done":
        raise SystemExit(f"falló el procesamiento de {zip_path.name}: {st}")
    return int(st["audit_id"])


def _triage(client: Any, audit_id: int) -> None:
    """Un poco de triage realista: riesgos aceptados y un falso positivo (se heredan a la siguiente)."""
    findings = client.get(f"/api/audits/{audit_id}/findings", params={"estado": "todos"}).json()
    bajas = [f["id"] for f in findings if f["criticidad"] == "Baja"]
    medias = [f["id"] for f in findings if f["criticidad"] == "Media"]
    if bajas[:3]:
        client.put(f"/api/audits/{audit_id}/triage", json={
            "finding_ids": bajas[:3], "estado": "aceptado",
            "nota": "Riesgo aceptado por el cliente (ventana de cambio en Q1).",
        }).raise_for_status()
    if medias[:1]:
        client.put(f"/api/audits/{audit_id}/triage", json={
            "finding_ids": medias[:1], "estado": "falso_positivo",
            "nota": "Configuración compensada por ACL en el equipo de borde.",
        }).raise_for_status()


def _backdate(data_dir: Path, audit_id: int, days: int) -> None:
    """La auditoría previa queda `days` días antes (misma forma de fecha que guarda la app)."""
    import sqlite3
    from datetime import datetime, timedelta

    con = sqlite3.connect(data_dir / "auditor.db")
    try:
        (fecha,) = con.execute("SELECT fecha FROM audits WHERE id=?", (audit_id,)).fetchone()
        sep = fecha[10] if len(fecha) > 10 else " "
        nueva = (datetime.fromisoformat(fecha) - timedelta(days=days)).isoformat(sep=sep, timespec="seconds")
        con.execute("UPDATE audits SET fecha=? WHERE id=?", (nueva, audit_id))
        con.commit()
    finally:
        con.close()


def _key(path: str, query: dict[str, Any] | None = None) -> str:
    return f"{path}?{urlencode(sorted(query.items()))}" if query else path


def _filename(content_disposition: str, fallback: str) -> str:
    from email.message import Message

    msg = Message()
    msg["content-disposition"] = content_disposition
    return msg.get_filename() or fallback


def _crawl(client: Any, lang: str, audit_ids: list[int], out: Path) -> dict[str, Any]:
    headers = {"Accept-Language": lang}
    snap: dict[str, Any] = {}
    # Descargas (entregables): archivo estático + nombre y tipo para reconstruir la respuesta.
    files: dict[str, dict[str, str]] = {}
    files_dir = out / "files"
    files_dir.mkdir(exist_ok=True)

    def get(path: str, query: dict[str, Any] | None = None) -> Any:
        r = client.get(path, params=query, headers=headers)
        r.raise_for_status()
        body = r.json()
        snap[_key(path, query)] = body
        return body

    def download(path: str, query: dict[str, Any], ext: str) -> None:
        r = client.get(path, params=query, headers=headers)
        r.raise_for_status()
        name = f"{lang}-{len(files) + 1}.{ext}"
        (files_dir / name).write_bytes(r.content)
        files[_key(path, {k: str(v).lower() if isinstance(v, bool) else v for k, v in query.items()})] = {
            "path": f"files/{name}",
            "filename": _filename(r.headers.get("content-disposition", ""), f"netauditor.{ext}"),
            "type": r.headers.get("content-type", "application/octet-stream"),
        }

    for path in ("/api/health", "/api/audits", "/api/clients", "/api/dashboard", "/api/rules",
                 "/api/config/audit-profile", "/api/config/module-commands"):
        get(path)
    download("/api/rules/template.xlsx", {}, "xlsx")
    for aid in audit_ids:
        base = f"/api/audits/{aid}"
        for sub in ("", "/summary", "/coverage", "/topology"):
            get(base + sub)
        for dev in get(f"{base}/devices"):
            get(f"{base}/devices/{dev['id']}")
        # El frontend filtra esta lista en el navegador (criticidad, categoría, equipo, estado).
        for f in get(f"{base}/findings", {"estado": "todos"}):
            for modo in ("contexto", "completo"):
                get(f"{base}/findings/{f['id']}/evidence", {"modo": modo})
        vdx = client.get(f"{base}/topology/export.vdx", params={"lang": lang})
        vdx.raise_for_status()
        (out / f"topologia-{aid}-{lang}.vdx").write_bytes(vdx.content)
        for fmt in ("json", "xlsx", "md", "zip"):
            for anonymize in (True, False):
                download(f"{base}/export/{fmt}", {"anonymize": anonymize}, fmt)
    a, b = audit_ids
    for x, y in ((a, b), (b, a)):
        get("/api/compare", {"a": x, "b": y})
        download("/api/compare/export.xlsx", {"a": x, "b": y}, "xlsx")
    snap["__files__"] = files
    return snap


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    p.add_argument("out", type=Path, help="Carpeta de salida (p. ej. frontend/dist-demo/demo-data)")
    args = p.parse_args(argv)
    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)

    from fastapi.testclient import TestClient
    from netauditor.api.app import create_app
    from netauditor.db.database import Database

    builder = _builder()
    with tempfile.TemporaryDirectory() as tmp_name:
        tmp = Path(tmp_name)
        previa = builder.build(tmp / "auditoria-q3.zip", without="ACC-SW03")
        actual = builder.build(tmp / "auditoria-q4.zip")
        Database.reset_instance()
        try:
            with TestClient(create_app(tmp / "data")) as client:
                a1 = _upload(client, previa, "Auditoría trimestral Q3",
                             "Red de ejemplo: núcleo, distribución, acceso, WAN, firewall y WLC.")
                _backdate(tmp / "data", a1, days=91)
                _triage(client, a1)
                a2 = _upload(client, actual, "Auditoría trimestral Q4",
                             "Misma red tras sumar ACC-SW03; hereda el triage de Q3.")
                for lang in LANGS:
                    snap = _crawl(client, lang, [a1, a2], out)
                    (out / f"{lang}.json").write_text(
                        json.dumps(snap, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                    print(f"{lang}: {len(snap)} respuestas", file=sys.stderr)
        finally:
            Database.reset_instance()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
