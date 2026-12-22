# Livestream-Kit

Livestream-Kit is an open-source, **self-hosted-only** toolkit for livestreamers. Streamers will discover tools in a library and manage their selections in **My Tools** on a centralized dashboard.

Users will install and operate the entire application with Docker Compose on their own infrastructure. They control the services, data, configuration, and platform credentials. There is no hosted SaaS edition, subscription, hosted account requirement, or mandatory external SaaS service.

**Phase 4.3.2 — Local Instance Setup** provisions one local administrator and a personal workspace. [Apply both migrations](docs/DEVELOPMENT.md#api-connection-and-migrations), [start the API](docs/DEVELOPMENT.md#local-applications) and complete [first-run setup](docs/DEVELOPMENT.md#first-run-setup) privately before exposing the installation. Public registration is disabled. Setup requires no SMTP, email verification or external identity service. Sign-in is still pending.

The first planned tool is the [Stream Alerts MVP](docs/PRODUCT.md#stream-alerts--platform-independent-core) for testing simulated alerts in OBS. Kick is the first planned real integration, followed by Twitch for the first release and YouTube Live later. See the [self-hosted architecture](docs/ARCHITECTURE.md).

## Planned tool categories

- **Alerts & Events** — Announce activity as it happens on stream.
- **Overlays & Widgets** — Present visual elements on the stream.
- **Chat Tools & Bots** — Support interactions in stream chat.
- **Interactive Games** — Let viewers participate in gameplay.
- **Entertainment Tools** — Support audience entertainment outside gameplay.

## Project documentation

See [Product](docs/PRODUCT.md) for scope and [Roadmap](docs/ROADMAP.md) for the current phase, task, and approvals. Contributors should read [Development](docs/DEVELOPMENT.md) and coding agents must follow [AGENTS.md](AGENTS.md).
