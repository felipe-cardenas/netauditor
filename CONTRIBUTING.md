# Contribuir a NetAuditor

Gracias por el interés. Reportes de errores, ideas de reglas nuevas y mejoras son bienvenidos.

## Reportar un problema

Abre un *Issue* con:

- Qué hiciste, qué esperabas y qué pasó.
- Versión de NetAuditor (nombre del .zip descargado o `git describe`) y sistema operativo.
- Si el problema es con una salida de comando concreta, adjunta un fragmento **anonimizado**: nunca subas configuraciones reales con IPs, contraseñas, comunidades SNMP ni nombres de clientes.

## Entorno de desarrollo

Requisitos: Python 3.11+ y Node 22.

```bash
# Backend
python -m venv backend/.venv
backend/.venv/Scripts/activate      # Windows; en Linux/macOS: source backend/.venv/bin/activate
pip install -e "backend[dev]"
netauditor --no-browser             # API en http://127.0.0.1:8765

# Frontend (otra terminal)
cd frontend
npm ci
npm run dev                         # http://localhost:5173, con proxy a la API
```

## Antes de abrir un Pull Request

```bash
cd backend && ruff check . && mypy src/netauditor/topology src/netauditor/api && pytest -q
cd frontend && npx eslint src && npx tsc --noEmit && npx vitest run
python scripts/check_publish.py .
```

La CI corre lo mismo en Linux y Windows, más el build de Docker y las pruebas end-to-end.

## Reglas de auditoría

Las reglas viven en `backend/src/netauditor/rules/` (YAML). Una regla nueva debe venir con una prueba que muestre un caso que la dispara y uno que no.

## Demo

La demo de GitHub Pages se genera con el backend real procesando `examples/demo-dataset`:

```bash
cd frontend && npm run build:demo && cd ..
python scripts/build_demo_snapshot.py frontend/dist-demo/demo-data
```
