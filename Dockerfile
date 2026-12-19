FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM python:3.14-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 BOLIFY_ENV=production AUTO_MIGRATE=0 SECURE_COOKIE=1
WORKDIR /app
COPY requirements.lock ./
RUN python -m pip install --no-cache-dir --disable-pip-version-check -r requirements.lock \
    && groupadd -g 10001 bolify \
    && useradd --uid 10001 --gid bolify --no-create-home --shell /usr/sbin/nologin bolify
COPY app.py alembic.ini ./
COPY backend ./backend
COPY migrations ./migrations
COPY --from=frontend /build/dist ./dist
USER 10001:10001
EXPOSE 8010
HEALTHCHECK --interval=15s --timeout=4s --start-period=12s --retries=3 \
  CMD ["python","-c","import urllib.request; urllib.request.urlopen('http://127.0.0.1:8010/healthz',timeout=3)"]
CMD ["python","-m","uvicorn","app:app","--host","0.0.0.0","--port","8010","--no-access-log","--log-level","warning","--no-proxy-headers"]
