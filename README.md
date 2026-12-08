# NetAuditor

Auditor de configuraciones de redes Cisco (IOS, IOS-XE, NX-OS y WLC). Le entregas las salidas de los comandos `show` de cada equipo y te devuelve los hallazgos priorizados, la topología de la red y los entregables listos para el cliente.

**[Probar la demo en el navegador →](https://felipe-cardenas.github.io/netauditor/)** · [Descargar para Windows](https://github.com/felipe-cardenas/netauditor/releases/latest)

![Inicio de NetAuditor](docs/img/inicio.png)

## Qué hace

- **Hallazgos priorizados:** 60 reglas (seguridad, interfaces, STP, routing/HA, hardware, inventario, monitoreo y wireless) con criticidad alta, media o baja, evidencia de la línea exacta y recomendación.
- **Triage:** marca hallazgos como aceptados o falsos positivos; la decisión se hereda en la siguiente auditoría del mismo cliente.
- **Topología:** mapa a partir de CDP/LLDP con el estado de cada enlace, vistas clásica, por capas y de auditoría, y exportación a Visio (`.vdx`), PNG y SVG.
- **Progreso por cliente:** compara dos auditorías y muestra qué se corrigió, qué es nuevo y qué sigue pendiente.
- **Entregables:** informe Excel, resumen Markdown, JSON y un paquete `.zip`, con opción de anonimizar hostnames e IPs.
- **Reglas editables:** activa o desactiva reglas e importa las tuyas desde una plantilla Excel.
- Interfaz en español e inglés.

| Resumen | Hallazgos |
|---|---|
| ![Resumen ejecutivo](docs/img/resumen.png) | ![Lista de hallazgos](docs/img/hallazgos.png) |
| **Topología** | **Progreso** |
| ![Mapa de topología](docs/img/topologia.png) | ![Comparación entre auditorías](docs/img/progreso.png) |

## Privacidad

NetAuditor corre en tu equipo. Las configuraciones no salen a internet: el servidor escucha solo en `127.0.0.1` y los datos quedan en una carpeta local. No tiene usuarios ni contraseñas, así que no lo expongas fuera de una red de confianza.

La demo web usa una red ficticia y es de solo lectura.

## Instalación

**Windows (.exe):** descarga `NetAuditor-vX.Y.Z-windows.zip` desde [Releases](https://github.com/felipe-cardenas/netauditor/releases/latest), descomprime y ejecuta `NetAuditor.exe`. Se abre el navegador en http://127.0.0.1:8765. Cerrar la ventana negra detiene el servidor.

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

Opciones: `--port`, `--host`, `--no-browser`, `--data-dir`.

## Uso

1. Por cada equipo, guarda en un `.txt` las salidas de los comandos (la lista está en **Ajustes → Comandos esperados para cobertura**, según los módulos de reglas que actives).
2. Comprime los `.txt` en un `.zip` y súbelo en **Nueva auditoría**, indicando el cliente.
3. Revisa resumen, hallazgos y topología; descarga los entregables.

En [`examples/demo-dataset`](examples/demo-dataset) hay una red ficticia de 8 equipos para probar (`demo-dataset.zip`).

## Contribuir

Ver [CONTRIBUTING.md](CONTRIBUTING.md). Las sugerencias y reportes de errores son bienvenidos en *Issues*.

## Licencia

[MIT](LICENSE). Componentes de terceros en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
