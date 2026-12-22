# Livestream-Kit roadmap

## Current work

- **Active task 4.3.2 — Local Instance Setup and Admin Bootstrap** is authorized for [first-run setup](DEVELOPMENT.md#first-run-setup) and disabling public registration. Live PostgreSQL verification, independent review and user acceptance are pending.
- **Acceptance criteria** — Report setup state, atomically create one administrator and workspace, and reject concurrent or repeated initialization and public registration. Verify rollback, Argon2id, input validation, rate limits and redaction. Pass migration checks, tests, strict type and declaration checks, lint, formatting and the API build.

### Application foundation history

- **4.1 Application Workspace Foundation** introduced the local API, empty Dashboard, shared health contract and supporting tooling. Its liveness endpoint remains independent of database availability.
- **4.2.1 PostgreSQL and Drizzle ORM Foundation** added pooled connections, API readiness and migration tooling.
- **4.2.2 Initial User and Workspace Database Schema** added the account and workspace migration and [constraint tests](DEVELOPMENT.md#api-connection-and-migrations).
- **4.3.1 User Registration and Account Provisioning** introduced Argon2id and transactional provisioning. First-run setup replaces the public registration flow.

### Development preparation history

- **3.1 Git Repository Foundation**, **3.2 Runtime Standardization**, and **3.3 Monorepo Workspace Foundation** are complete.
- **3.4 Development Quality Tooling** was implemented and independently reviewed in 3.4.1. Task 3.4.2 addressed M1, M2, and M4.
- **3.5** added the [PostgreSQL Compose foundation](DEVELOPMENT.md#local-postgresql). Database runtime verification is separate from API liveness.

## Tracking each task

For each separately approved task, record the active task, acceptance criteria, status, and approval under Current work. Define a pass condition for each criterion before starting. Specify the action or input, expected result, and check that will demonstrate it. Report the observed result against each criterion. Keep future work outside the active task.

## Phase status and planned sequence

Each phase after Phase 0 depends on the user's explicit acceptance of the previous phase. Apply the [development workflow](DEVELOPMENT.md) to each task. Phase criteria describe completion, never permission to start.

| Phase | Status or evidence required for completion |
| --- | --- |
| 0. Planning foundation | All six documents pass link and consistency checks. Review confirms five categories, all exclusions, platform order, explicit open decisions, and approval rules. |
| 1. Product Definition | Closed and approved, including the [Stream Alerts MVP definition](PRODUCT.md#stream-alerts--platform-independent-core). |
| 2. Technical Planning | Closed and approved. The [self-hosted architecture](ARCHITECTURE.md) is documented and validated. |
| 3. Development Preparation | Git, runtime, workspace, quality tooling, and database foundations are in place. |
| 4. Application foundation and Stream Alerts core | Only 4.3.2 is active. For separately approved core tasks, cover workspace and widget boundaries, settings persistence, and restart limitations. Pass the [MVP acceptance criteria](PRODUCT.md#mvp-acceptance-criteria) using simulated events and actual OBS Browser Source output without platform credentials or a live connection. Record results as simulated. |
| 5. Kick integration | After core acceptance and separate approval, meet the integration requirements below for Kick. Repeat the core checks without a connection. |
| 6. Twitch integration | After Kick acceptance and separate approval, meet the same requirements for Twitch. Pass affected Kick and core regressions before first-release readiness. |
| 7. Additional release tools | Complete the cycle below for every remaining approved tool. If none remain, record that the release list contains only the first tool. |
| 8. First-release readiness | Verify Docker Compose installation on user-controlled infrastructure without a hosted account or mandatory SaaS. Verify approved platform workflows separately. Pass required quality, migration, security, and regression checks. Verify usage instructions, include the approved license, and disclose limitations. |
| 9. YouTube Live | After the first release, obtain separate approval for YouTube Live workflows and checks before implementation. Verify every approved case on YouTube Live and pass affected Kick and Twitch regressions. |

Publication requires explicit user approval separate from release readiness.

## Proposed requirements for each real integration

Apply these steps separately to Kick and Twitch. Neither integration is part of the core MVP.

1. Before implementing each platform's adapter, verify supported events, available display information, permitted authorization methods, and minimum permissions against the platform's current documentation. Identify any access prerequisites and gaps. Leave unsupported or unknown capabilities out of the approved behavior.
2. Obtain user approval for that platform's event list, how events should appear in Stream Alerts, the BYOK experience, and success and failure cases. Arrange authorized access for real verification. Obtain separate approval for each implementation task.
3. Verify each approved event from the actual platform through to OBS. Check denied or revoked access and invalid events against the approved failure behavior. Record observed results separately from simulated tests. If real verification is unavailable, report the integration as unverified and keep the phase open.

## Additional tools in Phase 7

Start only after the first tool has passed both the Kick and Twitch phases. Repeat for one additional tool at a time.

1. Obtain explicit user approval for that tool's scope, platform differences, success and failure cases, and security checks. Inclusion in the release list alone grants no implementation permission.
2. Use separately approved implementation tasks for Kick first, then Twitch. Each must meet its own criteria, pass independent Codex Code Review, and pass affected regression checks.
3. Show that all approved cases pass on their target platforms. Obtain user acceptance of the tool before requesting approval for another.
