# NetAuditor en un contenedor: API + interfaz web en un solo proceso.
#   docker build -t netauditor .
#   docker run --rm -p 127.0.0.1:8765:8765 -v netauditor-data:/data netauditor
# NetAuditor no tiene autenticación: publica el puerto solo en 127.0.0.1
# (o en una red de confianza).

# --- 1) Interfaz web ---------------------------------------------------------
FROM node:22-alpine AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- 2) Backend ---------------------------------------------------------------
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NETAUDITOR_DATA_DIR=/data

WORKDIR /app
COPY backend/ ./backend/
RUN pip install ./backend \
 && useradd --system --uid 10001 --home /data netauditor \
 && mkdir -p /data && chown netauditor /data

# La SPA va junto al paquete instalado (static/ no entra al wheel: está en .gitignore).
COPY --from=web /src/frontend/dist /tmp/static
RUN PKG=$(python -c "import netauditor, pathlib; print(pathlib.Path(netauditor.__file__).parent)") \
 && rm -rf "$PKG/static" && mv /tmp/static "$PKG/static"

USER netauditor
VOLUME ["/data"]
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8765/api/health', timeout=4).status == 200 else 1)"
CMD ["netauditor", "--host", "0.0.0.0", "--port", "8765", "--no-browser"]
