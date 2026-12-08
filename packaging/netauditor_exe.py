"""Punto de entrada del .exe de Windows: mismo comando que `netauditor`."""
from netauditor.cli import main

if __name__ == "__main__":
    raise SystemExit(main())
