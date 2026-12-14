<div align="center">

<img src="public/icon.svg" width="72" alt="">

# Paperless Pocket

**A fast, mobile-friendly web interface for [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx).**<br>
Search, scan and sort your documents from any device, even offline.

[![MIT license](https://img.shields.io/badge/license-MIT-24453a)](LICENSE)
![Paperless-ngx 2.20](https://img.shields.io/badge/Paperless--ngx-2.20-24453a)
![React 18](https://img.shields.io/badge/React_18-TypeScript-24453a)

[Features](#features) · [Install](#install) · [Configure](#configuration) · [Security](#security-and-privacy) · [Contribute](#development)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" alt="Home page on a computer, and an electricity bill open on a phone">
</picture>

Paperless Pocket runs next to your Paperless-ngx and only uses its REST API. Your documents and database stay where they are: you can stop using this interface at any time without migrating anything.

> [!NOTE]
> Beta, unofficial project. It is not affiliated with or endorsed by the Paperless-ngx team.

## Features

- **Find**: full-text search that also matches the beginning of words, with highlights, live suggestions, filters and saved views.
- **Scan**: the live camera outlines the page and takes the photo by itself. Pages are straightened, cleaned of shadows and sent as a single PDF.
- **Sort the inbox**: check the suggestions, fix the details, mark as done, move to the next document.
- **Edit pages**: rotate, reorder, remove or split pages, merge documents. Originals go to the trash.
- **Work offline**: installable app with a copy of all your documents. Changes to titles, dates, tags and other fields are sent later. If a field also changed in Paperless-ngx, the app asks which version to keep.
- **Undo**: after moving to the trash, marking as done or editing in bulk.
- **Follow imports**: what is being processed, what failed and why.
- **Share**: create share links, and receive files from other apps on Android and desktop Chrome.
- **Make it yours**: light or dark theme, main color, app name, home page sections. In English, French, German and Spanish.

It also has a PDF viewer with zoom and full screen, notes, custom fields, bulk editing, a trash with restore, and two-factor sign-in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/mobile-dark.png">
  <img src="docs/images/mobile-light.png" alt="On a phone: home page, scanner outlining a page, document list and settings">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/document-dark.png">
  <img src="docs/images/document-light.png" alt="Electricity bill on a computer, with its date, correspondent, type and tags">
</picture>

<sub>Screenshots made with fictional documents.</sub>

## Install

You need a running Paperless-ngx that supports version 9 of its REST API. Development is done against
Paperless-ngx 2.20.10; other versions are untested.

### Next to an existing Paperless-ngx

Add this service to your Paperless-ngx `docker-compose.yml`:

```yaml
  paperless-pocket:
    image: ghcr.io/paulbouvignies/paperless-pocket:latest
    restart: unless-stopped
    environment:
      PAPERLESS_UPSTREAM: webserver:8000 # name and port of your Paperless-ngx service
    ports:
      - "127.0.0.1:8080:80"
```

Run `docker compose up -d paperless-pocket`, open <http://localhost:8080> and sign in with your Paperless-ngx account.

The address you use must be allowed by Paperless-ngx: set `PAPERLESS_URL` (or `PAPERLESS_ALLOWED_HOSTS`) to match it.

### From scratch

[`examples/docker-compose.yml`](examples/docker-compose.yml) starts Paperless-ngx and this interface together.

### Behind a reverse proxy

Point your domain at port 80 of the `paperless-pocket` container. It forwards `/api/` and `/share/` to Paperless-ngx,
so mobile apps that use the API, and existing share links, keep working on the same domain. Paperless-ngx itself
no longer needs to be exposed.

Use HTTPS: browsers only allow app installation and offline mode on HTTPS or `localhost`.

<details>
<summary>Traefik labels</summary>

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.paperless-pocket.rule=Host(`paperless.example.com`)
      - traefik.http.routers.paperless-pocket.entrypoints=websecure
      - traefik.http.routers.paperless-pocket.tls.certresolver=letsencrypt
      - traefik.http.services.paperless-pocket.loadbalancer.server.port=80
```

Remove the router for the same domain from your Paperless-ngx service.
</details>

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PAPERLESS_UPSTREAM` | `paperless:8000` | Host and port of Paperless-ngx on the Docker network |
| `PAPERLESS_ADMIN_URL` | empty | Public URL of the classic interface. Shows an "open in Paperless" button on documents |

Uploads are limited to 200 MB. The container uses Docker's internal DNS, so it must be on a user-defined network
(the default with Docker Compose).

## Known limitations

- German and Spanish have not been proofread by native speakers yet. Corrections are welcome.
- Editing pages creates a new document: notes, share links and the archive number stay with the original.
- iOS does not let web apps receive files shared from other apps.
- Offline, only document fields can be changed: no uploads, notes or deletions.
- The icon of the installed app keeps its default colour.
- Settings are stored per device and are not synchronised between devices.
- Single sign-on is not supported. Two-factor sign-in accepts codes from an authenticator app, but not recovery codes:
  Paperless-ngx refuses them on its API. Two-factor authentication is set up in the classic interface.
- Permissions are not reflected in the interface: an action that your account cannot perform is displayed, then
  refused by Paperless-ngx.
- Users, workflows, mail rules and settings are managed in the classic interface.
- The trash page assumes the default 30-day retention.
- Files are not stored for offline use in Safari private browsing.

## Security and privacy

- The app makes no request to third-party services: no analytics, and fonts are included.
- The API token is kept in the browser's `localStorage`.
- The offline copy holds **all your documents, unencrypted by the app**, in browser storage. It relies on your
  device's own encryption. Changes made offline wait in the same browser storage until they are sent. Signing out deletes it. You can refuse it when signing in, or turn it off in the settings:
  do so on a shared computer.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Development

```bash
npm ci
npm run dev        # http://localhost:5173, expects Paperless-ngx on http://127.0.0.1:8000
npm run build
npx playwright install chromium webkit
npm test           # mocked API, no Paperless-ngx needed
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Third-party licenses are included in the built app at `/THIRD_PARTY_LICENSES.txt`.
