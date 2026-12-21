# Livestream-Kit architecture

These are the approved technical decisions for the [product](PRODUCT.md). They describe the intended system. The [roadmap](ROADMAP.md) governs delivery and approval. The Stream Alerts core remains independent of real streaming platforms.

## Deployment and ownership

Livestream-Kit is open source and **self-hosted only**. Users operate all services on their own infrastructure and control their data, configuration, and credentials. There is no hosted SaaS edition, hosted account dependency, subscription, or mandatory external SaaS service.

Docker Compose is the installation and local development model. Use production-optimized Docker images for deployment. The initial installation has three parts.

| Component | Boundary |
| --- | --- |
| One NestJS API deployment | A single modular backend runs application services, tool logic, platform adapters, and event handling in one process. |
| One PostgreSQL database | The database service holds persistent application data, including workspace-owned settings and encrypted platform credentials. |
| Static frontend assets | Serve the Dashboard and independent OBS widget builds from the user's deployment. |

Keep internal modules independently maintainable. The initial release has no microservices, Redis, BullMQ, or separate object storage service. Kubernetes is not required.

## Repository and frontend

Use a TypeScript monorepo with pnpm Workspaces and Turborepo. TypeScript applies throughout the application. The [development workflow](DEVELOPMENT.md) defines testing, migrations, and dependency controls.

The Dashboard is one modular React application built with Vite. Tool Library, My Tools, Account, and Settings are separate modules within it. Avoid micro-frontends. The initial interface is English, ready for internationalization, with light and dark themes.

| Concern | Approved choice |
| --- | --- |
| Presentation | Tailwind CSS, shadcn/ui, and Lucide icons |
| Global client state | Zustand |
| Server state | TanStack Query |
| Forms and validation | React Hook Form and Zod |

## Backend and data

- **API** — Run NestJS on Node.js. Version REST routes under `/api/v1` initially. Use WebSocket for bidirectional real-time communication. Reserve Server-Sent Events (SSE) for appropriate one-way server-to-client streams.
- **Persistence** — Use PostgreSQL through Drizzle ORM. Generate version-controlled migrations with Drizzle Kit. Production schema changes require review and testing.
- **File storage** — Access files through a storage abstraction with the local filesystem as the default. An optional S3-compatible adapter may follow. Do not add MinIO or another storage service without an approved MVP need. Media uploads remain outside the Stream Alerts core.

## Accounts, workspaces, and email

Livestream-Kit manages its own email/password authentication and server-side sessions. Use HttpOnly, Secure cookies with a SameSite policy appropriate to the deployment. Later external OAuth sign-in providers are optional. Application sign-in never grants Kick or Twitch authorization.

Create a personal workspace for each user. The backend enforces workspace ownership and authorization on all data access, including real-time subscriptions. For account requests, check the user's workspace permissions. For widgets, restrict access to the authorized instance within its workspace. Team workspaces may follow later. Team collaboration is outside the initial MVP.

Use an email provider abstraction with administrator-configured SMTP initially. Email verification and password reset messages are available when SMTP is configured. Without SMTP, those messages cannot be sent. No external email provider is mandatory. Marketing email is out of scope.

## Platform adapters and events

The Test Event Generator supplies simulated inputs for the core. Later, separate adapters will implement a common platform interface, first for Kick and then Twitch. Both integrations are planned for the first release. YouTube Live is deferred. Normalize events into a shared internal model, retaining their origin, event kind, and platform-specific metadata. Tools consume the common model. A simulated event cannot verify connectivity.

1. Validate input and verify the origin of real platform events before accepting them. Reject unsupported events.
2. Dispatch accepted events through an in-process, in-memory event bus. Stream Alerts presents queued alerts sequentially in arrival order for each configured instance.
3. Retry only transient failures with exponential backoff and a bounded attempt count. Never retry indefinitely. Apply idempotency protection where repeated processing could duplicate effects.

**Delivery limitation** — Settings and instance identities persist, but the event bus and pending alerts do not provide durable delivery across restarts. In-flight or queued events can be lost. There is no durable PostgreSQL event queue initially.

## OBS Browser Source widgets

Each widget is an independent frontend application with its own static build and isolated CSS. Use Shadow DOM only where justified. Each configured tool instance has a stable, unique Browser Source URL across sessions and settings changes.

Use a long, random, revocable widget credential separate from the user's account session and platform credentials. Manage rotation and revocation through the authenticated Dashboard. A stable instance address must never allow a revoked credential to keep working.

Authorize only the widget's own instance data. The public widget endpoint exposes no management operations. Treat credential-bearing URLs as sensitive and mask them in logs.

## Security requirements

- **BYOK** — Follow each platform's official authorization mechanism and request only necessary permissions. Do not assume an API key can be entered manually. Protect credentials and user secrets in transit and at rest. Keep platform credentials out of widget URLs, alerts, and test data.
- **Key custody** — Encrypt platform credentials and API secrets before storing them in PostgreSQL. Keep encryption keys outside PostgreSQL. The self-hosted administrator controls key configuration and supplies keys via environment variables or Docker secrets restricted to the consuming service. Plan for key rotation while preserving access to previously encrypted data.
- **Input and authorization** — Validate and sanitize external inputs and events on the backend. Reject invalid or unverified platform events. Never rely on the Dashboard to enforce workspace access. Check authorization before acting on a streamer's behalf.
- **Rate limits** — Layer IP, user, workspace, and endpoint-specific limits. Apply stricter limits to authentication and sensitive operations. Limit OBS widgets separately. The initial design requires no Redis.
- **Logging** — Use Pino structured logging and request correlation IDs. Mask sensitive data, including OBS credentials, before logging. Never expose secrets or sensitive user data in logs, error responses, source control, or test reports. Use synthetic values in examples and test fixtures.

## Operating assumptions and limits

The administrator controls the host, HTTPS access for Secure cookies, persistent storage, and encryption keys. Workspace isolation does not protect against a compromised host. Losing the keys can make stored credentials unreadable. Multiple API replicas would require revisiting in-process events and rate limiting.
