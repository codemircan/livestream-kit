# Livestream-Kit

Livestream-Kit is an open-source, **self-hosted-only** toolkit for livestreamers. Streamers will discover tools in a library and manage their selections in **My Tools** on a centralized dashboard.

Users will install and operate the entire application with Docker Compose on their own infrastructure. They control the services, data, configuration, and platform credentials. There is no hosted SaaS edition, subscription, hosted account requirement, or mandatory external SaaS service.

**Phase 4.2.2 — User and Workspace Schema** adds the first [database migration](docs/DEVELOPMENT.md#api-connection-and-migrations) for accounts and personal workspaces. Registration and sign-in are still pending. Configure [PostgreSQL](docs/DEVELOPMENT.md#local-postgresql) before [starting the API and Dashboard](docs/DEVELOPMENT.md#local-applications).

The first planned tool is the [Stream Alerts MVP](docs/PRODUCT.md#stream-alerts--platform-independent-core) for testing simulated alerts in OBS. Kick is the first planned real integration, followed by Twitch for the first release and YouTube Live later. See the [self-hosted architecture](docs/ARCHITECTURE.md).

## Planned tool categories

- **Alerts & Events** — Announce activity as it happens on stream.
- **Overlays & Widgets** — Present visual elements on the stream.
- **Chat Tools & Bots** — Support interactions in stream chat.
- **Interactive Games** — Let viewers participate in gameplay.
- **Entertainment Tools** — Support audience entertainment outside gameplay.

## Project documentation

See [Product](docs/PRODUCT.md) for scope and [Roadmap](docs/ROADMAP.md) for the current phase, task, and approvals. Contributors should read [Development](docs/DEVELOPMENT.md) and coding agents must follow [AGENTS.md](AGENTS.md).
