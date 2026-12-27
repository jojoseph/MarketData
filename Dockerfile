# Networks that inspect HTTPS need an extra root certificate for downloads. It can be
# passed as the optional build secret "ca_bundle", which never becomes part of the image.

# Stage 1: build the frontend as a static export
FROM node:26-slim AS frontend
WORKDIR /build
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca_bundle; fi; \
    npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python backend, which also serves the static export
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /bin/uv

# Same layout as the repository, so the backend finds /app/db and /app/static.
# The volume at /app/db does not hide the schema code in /app/backend/db.
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 \
    UV_NO_CACHE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH="/app/backend/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export SSL_CERT_FILE=/run/secrets/ca_bundle; fi; \
    uv sync --locked --no-dev
COPY backend/ ./
COPY --from=frontend /build/out /app/static

# A new named volume copies the ownership of this directory, so the app can write to it
RUN useradd --create-home --uid 1000 app \
    && mkdir /app/db \
    && chown app:app /app/db
USER app
VOLUME /app/db
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --start-interval=1s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=2)"]

# One worker, because prices are held in memory. The shutdown timeout stops open
# price streams from delaying the container's exit.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--timeout-graceful-shutdown", "2"]
