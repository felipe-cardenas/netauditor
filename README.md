# NetAuditor
Auditor de configuraciones de redes Cisco (IOS, IOS-XE, NX-OS, WLC): parsea salidas de comandos, aplica reglas y genera hallazgos.

NetAuditor es una aplicación web local: el comando `netauditor` levanta el servidor en 127.0.0.1 y abre el navegador. No tiene autenticación; no lo expongas fuera de una red de confianza.

## Instalación

**Windows (.exe):** descarga `NetAuditor-vX.Y.Z-windows.zip` desde *Releases*, descomprime y ejecuta `NetAuditor.exe`. Cerrar la ventana detiene el servidor.

**Docker:**

```bash
docker build -t netauditor .
docker run --rm -p 127.0.0.1:8765:8765 -v netauditor-data:/data netauditor
```

Abre http://127.0.0.1:8765. Las auditorías quedan en el volumen `netauditor-data`.

**Desde el código (Python 3.11+ y Node 22):**

```bash
pip install -e backend
cd frontend && npm ci && npm run build:embed && cd ..
netauditor
```

Para compilar el .exe localmente: `pip install pyinstaller` y luego `pyinstaller packaging/netauditor.spec` (con la interfaz ya embebida).

Proyecto en construcción.
