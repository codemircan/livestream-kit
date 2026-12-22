# Livestream-Kit product scope

## Confirmed distribution and ownership

Livestream-Kit is open source and **self-hosted only**. Users install and operate the entire application with Docker Compose on their own infrastructure. They control application services, user data, configuration, and platform credentials. A hosted SaaS edition is out of scope. No hosted account, subscription, or external SaaS service is required.

First-run setup creates one local administrator and a personal workspace on the user's installation. There is no public registration. Setup requires no email verification, SMTP configuration or external identity provider. Signing in to Livestream-Kit is separate from authorizing Kick or Twitch. Team collaboration is outside the initial MVP.

## Confirmed experience — tool library, dashboard, and My Tools

The library and dashboard combine discovery and management in the same self-hosted application.

- The **tool library** organizes the full collection by category for discovery.
- The **centralized dashboard** gives streamers one place to manage tools across categories.
- **My Tools** is the dashboard view of a streamer's selections from the library. Streamers open their configured Stream Alerts instance here.

## Confirmed categories

The five categories are fixed. The following working definitions distinguish them by a tool's primary purpose.

| Category | Primary purpose |
| --- | --- |
| Alerts & Events | Announce a specific stream event, even when the announcement appears in an overlay. |
| Overlays & Widgets | Present visual content on stream when the display itself is the main purpose. |
| Chat Tools & Bots | Support conversation and interaction within stream chat. |
| Interactive Games | Engage participants in rule-based play, including games that take input through chat. |
| Entertainment Tools | Support non-game activities intended to entertain the audience. Classify tools primarily for announcements, visual display, or chat in their respective categories. |

Category membership alone does not approve a tool or require it at launch. New categories and features require explicit user approval.

## Confirmed platform priorities

Build the platform-independent core first. Kick is the first real integration priority. Twitch support is planned for the first release. YouTube Live comes later.

## Stream Alerts — Platform Independent Core

### Approved MVP definition

**Stream Alerts** is the first tool, under **Alerts & Events**. Its purpose is to turn an incoming event into a visible on-stream announcement. OBS Browser Source is a primary delivery method. The streamer controls OBS.

The initial alert engine must work independently of any streaming platform. The **Test Event Generator** simulates incoming events within Stream Alerts. Initial development must work without a live Kick API connection. Real Kick and Twitch integrations require later, separately approved tasks. This core MVP is one milestone toward the first release.

**Bring Your Own Key (BYOK)** is a core principle. Streamers retain control of their own credentials and authorize access according to each platform's rules. A manually entered API key cannot be assumed to be supported.

### MVP workflow

1. Find **Stream Alerts** in **Alerts & Events**, select it, and open it from **My Tools** without connecting a platform.
2. Customize the message and text color of the single basic alert design. Apply the settings. Alerts display for five seconds by default.
3. Copy the Browser Source address for this configured Stream Alerts instance. In OBS, add a Browser Source with that address to the intended scene.
4. Open the Test Event Generator. Before triggering a simulated alert, the streamer must see a warning that the alert can appear on stream.
5. Trigger a test and check the message, color, and visible **TEST** indicator in OBS. Adjust the settings and repeat using the same source.

### Required behavior

- **Settings** — Each configured instance retains its last valid settings across sessions. Reject blank or whitespace-only messages without replacing the saved message.
- **Browser Source** — Each user's configured tool instance has its own unique address. It stays the same across settings changes and sessions. An alert for one instance appears only on that instance's output.
- **Queue** — If an alert is active, queue subsequent alerts in arrival order. Display one at a time for its full duration. When no alert is active, the OBS output is transparent.
- **Events** — Distinguish the event kind from its origin. Reject unsupported events before they enter the queue. The Test Event Generator belongs to Stream Alerts and needs no platform credentials. Every simulated alert must visibly show **TEST** throughout its display.
- **Verification** — A test demonstrates simulated alert delivery only. It cannot establish a platform connection or verify real events. Future real events must come from a verified platform source.

### Outside the initial MVP

Audio, media uploads, multiple alert styles, and real platform integrations are excluded. The core requires no streaming platform sign-in or platform credentials.

**Proposed for later integrations** — Explain required access before authorization, show connection status, and explain how to disconnect or revoke access. The [security requirements](ARCHITECTURE.md#security-requirements) already exclude platform credentials from Browser Source addresses, alerts, and test data.

### MVP acceptance criteria

These checks apply to the future implementation. Run them without a connected platform, live API access, or platform credentials.

| Action | Observable result |
| --- | --- |
| Select Stream Alerts in the library and open My Tools. | Stream Alerts appears there and opens directly to customization and testing without a sign-in or key prompt for a platform. |
| Add the supplied address to OBS before sending an event. | The idle source is transparent. |
| Open the Test Event Generator and prepare to trigger a test. | A warning about on-stream visibility appears before the alert is triggered. |
| Set the message to “Welcome” in blue and send a test. | OBS shows one blue “Welcome” alert with **TEST** visible for the full default five seconds, then returns to transparency. |
| Change the message and color, end the session, reopen the same instance, and test again. | The new settings persist, the address is unchanged, and the original OBS source displays the updated alert without reconfiguration. |
| Compare two separately configured instances and trigger a test on one. | Their addresses differ. Only the targeted instance displays the alert. |
| Trigger one test, then two more before the first finishes. | Three alerts appear in arrival order, each once for its full duration, without overlap or interruption. The source is transparent after the last alert. |
| Try to apply an empty message, then a whitespace-only message. | Both are rejected. The next test uses the last valid message. |
| Submit an unsupported event while a valid alert is active. | The active alert finishes normally. No alert for the unsupported event appears or waits in the queue. |
| Inspect the tool after a test. | No platform is shown as connected or verified by the simulation. |

## Out of scope

- Analytics
- OBS control center
- Stream Deck replacement
- General-purpose automation platform
- Broad developer marketplace

## Open product questions

- How should removing a tool from My Tools affect its saved settings and Browser Source address?
- Which real events, permissions, and authorization methods can each platform support? Which differences should streamers see?
- What should happen to incoming or queued alerts while the OBS source is unavailable?
- Does the first release include anything beyond Stream Alerts?
- Which open-source license should the project use?
