"""Escaner de publicacion: busca marcas, instancias, IPs y archivos que no deben publicarse."""
from __future__ import annotations

import hashlib
import ipaddress
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path

SKIP_DIRS = {
    ".git", "data", "build", "dist", "node_modules", ".superpowers",
    ".claude", "__pycache__", ".venv", ".pytest_cache", ".mypy_cache", ".ruff_cache",
}
# Documentos internos de planificacion (ignorados por git, mencionan terminos prohibidos).
SKIP_PREFIXES = ("frontend/dist/", "docs/superpowers/")
# Terminos prohibidos (marcas, instancias): solo SHA-256 del termino en minusculas, nunca texto plano.
FORBIDDEN_DIGESTS = frozenset({
    "295fd2a305f61a00cea1f4b916471938ad304d72f713b42385ef162e91d8c9fa",
    "9b7b6cd2d55eab862e27aeae181472328e6ce4c68dc76872f62621211b1268b0",
    "b871a06c8171ea7d4a9337dab2789a2101a917eaa69c9136e45b94646b7907de",
    "7d43d90911564e838ca1e901d58af96085d4e41aedd3d461fd93a8ceb645af6d",
})
TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9._-]*")
_SPLIT_RE = re.compile(r"[._-]+")

INSTANCE_RE = re.compile(r"(?i)[a-z0-9-]+\.service-now\.com")
IP_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
VERSION_PREFIX_RE = re.compile(r"[Vv]ersion\s+$")

ALLOWED_NETS = [ipaddress.ip_network(n) for n in (
    "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "10.0.0.0/8", "127.0.0.0/8",
)]


@dataclass(frozen=True)
class Violation:
    path: str
    line: int
    reason: str


def _ip_allowed(text: str, before: str) -> bool:
    if text == "0.0.0.0" or text.startswith("255."):
        return True
    if VERSION_PREFIX_RE.search(before):
        return True
    try:
        addr = ipaddress.ip_address(text)
    except ValueError:
        return True  # octeto > 255: no es una IP (p. ej. numero de version)
    return any(addr in net for net in ALLOWED_NETS)


def _skipped(rel: Path) -> bool:
    return any(part in SKIP_DIRS for part in rel.parts) or rel.as_posix().startswith(SKIP_PREFIXES)


def _forbidden_file(rel: Path) -> bool:
    name = rel.name.lower()
    if name.endswith((".db", ".vdx")):
        return True
    if name.endswith(".xlsx") and (not rel.parts or rel.parts[0] != "examples"):
        return True
    return "logo" in name and name.endswith(".png")


def _token_hit(token: str, cache: dict[str, bool]) -> bool:
    hit = cache.get(token)
    if hit is None:
        parts = {token, *(p for p in _SPLIT_RE.split(token) if p)}
        hit = any(hashlib.sha256(p.encode()).hexdigest() in FORBIDDEN_DIGESTS for p in parts)
        cache[token] = hit
    return hit


def _iter_files(root: Path):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for name in sorted(filenames):
            yield Path(dirpath) / name


def scan(root: Path) -> list[Violation]:
    root = Path(root)
    found: list[Violation] = []
    for path in _iter_files(root):
        rel = path.relative_to(root)
        rel_posix = rel.as_posix()
        if _skipped(rel):
            continue
        if _forbidden_file(rel):
            found.append(Violation(rel_posix, 0, "archivo prohibido"))
            continue
        try:
            raw = path.read_bytes()
        except OSError:
            continue
        if b"\x00" in raw[:1024]:
            continue
        text = raw.decode("utf-8", errors="ignore")
        cache: dict[str, bool] = {}
        for lineno, line in enumerate(text.splitlines(), 1):
            lower = line.lower()
            if any(_token_hit(t, cache) for t in TOKEN_RE.findall(lower)):
                found.append(Violation(rel_posix, lineno, "marca prohibida"))
            if "service-now" in lower and INSTANCE_RE.search(line):
                found.append(Violation(rel_posix, lineno, "instancia externa"))
            for m in IP_RE.finditer(line):
                if not _ip_allowed(m.group(0), line[:m.start()]):
                    found.append(Violation(rel_posix, lineno, "IP no documental"))
    return found


def main(argv: list[str]) -> int:
    root = Path(argv[1]) if len(argv) > 1 else Path(".")
    violations = scan(root)
    for v in violations:
        print(f"{v.path}:{v.line}: {v.reason}")
    return 1 if violations else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
