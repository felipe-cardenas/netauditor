"""Empaqueta los volcados ficticios de raw/ en un ZIP listo para auditar."""
from __future__ import annotations

import argparse
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"

# Secretos inventados (para probar la anonimización). Se insertan tras la línea `hostname`
# de la configuración de cada equipo; los volcados de raw/ no se modifican.
DEMO_SECRETS = (
    "snmp-server community DEMOCOMM2024 RO",
    "enable secret 9 DEMOENABLEHASH77",
    "username demoadmin password 7 0822455D0A16",
    "username demouser secret 5 DEMOUSERHASH55",
    "crypto isakmp key DEMOPSK12345 address 0.0.0.0",
)


def _with_secrets(text: str) -> str:
    out: list[str] = []
    done = False
    for line in text.splitlines(keepends=True):
        out.append(line)
        if not done and line.startswith("hostname "):
            out.extend(s + "\n" for s in DEMO_SECRETS)
            done = True
    return "".join(out)


def build(out: Path, without: str | None = None, with_secrets: bool = False) -> Path:
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(RAW.glob("*.txt")):
            if without is not None and f.stem == without:
                continue
            if with_secrets:
                zf.writestr(f.name, _with_secrets(f.read_text(encoding="utf-8")))
            else:
                zf.write(f, arcname=f.name)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("positional_out", nargs="?", help="ruta de salida (alternativa a --out)")
    ap.add_argument("--out", help="ruta del ZIP de salida")
    ap.add_argument("--without", metavar="HOST", help="omite el volcado de este equipo")
    ap.add_argument("--with-secrets", action="store_true", help="inserta secretos inventados en la configuración")
    args = ap.parse_args()
    target = Path(args.out or args.positional_out or HERE / "demo-dataset.zip")
    print(build(target, args.without, args.with_secrets))
