# Two images from one file (docker/compose.yaml builds both; README "Deployment"):
# `api` is the backend, `web` carries the built frontend to the folder Caddy serves.
# .dockerignore is an allowlist, so no database, .env or .claude file reaches the build.

FROM node:22-slim AS web-build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY shared ./shared
COPY frontend ./frontend
RUN npm run build

FROM python:3.13-slim AS web
COPY --from=web-build /src/dist /dist
COPY docker/publish-web.sh /usr/local/bin/publish-web.sh
CMD ["sh", "/usr/local/bin/publish-web.sh"]

FROM python:3.13-slim AS api
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend ./
# The deployed database is the household's only copy: never create or seed one here.
ENV M4I_REQUIRE_DB=1
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
