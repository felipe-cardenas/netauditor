# -*- mode: python ; coding: utf-8 -*-
# Build del .exe de Windows (carpeta dist/NetAuditor con NetAuditor.exe).
# Requisitos previos, desde la raíz del repo:
#   pip install ./backend pyinstaller
#   cd frontend && npm ci && npm run build:embed && cd ..
#   pyinstaller packaging/netauditor.spec --noconfirm
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

import netauditor

pkg = Path(netauditor.__file__).parent
if not (pkg / "static" / "index.html").is_file():
    raise SystemExit("Falta la interfaz web: ejecuta `npm run build:embed` en frontend/ antes de empaquetar.")

datas = collect_data_files("netauditor", includes=["rules/**/*", "static/**/*"])
hiddenimports = (
    collect_submodules("netauditor")
    + collect_submodules("uvicorn")
    + ["multipart", "python_multipart"]
)

a = Analysis(
    ["netauditor_exe.py"],
    pathex=[],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "matplotlib", "IPython", "pytest"],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="NetAuditor",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    # Consola visible: muestra la URL y cerrar la ventana detiene el servidor.
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="NetAuditor",
)
