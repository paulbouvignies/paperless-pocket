# Stage 1: build the app. Runs on the build machine's own architecture, because the
# output is plain static files.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Stage 2: nginx serves the app and forwards /api and /share to Paperless-ngx.
FROM nginx:stable-alpine
# Where Paperless-ngx is reachable on the Docker network.
ENV PAPERLESS_UPSTREAM=paperless:8000
# Public URL of the classic Paperless-ngx UI. Empty hides the "open in Paperless" button.
ENV PAPERLESS_ADMIN_URL=""
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q --spider http://127.0.0.1/ || exit 1
