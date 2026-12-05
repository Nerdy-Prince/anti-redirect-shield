# Changelog

All notable changes to **Nerdy Prince · Comic Guard** are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/), and this
project adheres to [Semantic Versioning](https://semver.org/).

## [2.1.0] — 2026-12-05

### Added
- **Dedicated warning interstitial** (`blocked.html`) for redirects that cannot be
  caught inside the page. It shows the blocked destination and source, and offers
  *Open once · Always allow · Go back*. Being an extension page, sites can no
  longer win a redirect loop against the guard.
- **Strict navigation guard by default** (`navGuardMode: "all"`): any cross-site
  navigation the user did not explicitly start (typed / bookmark / reload /
  back-forward) is intercepted.
- Branding and GitHub links across the UI, popup, warning page and README.
- E2E coverage for 8 programmatic redirect vectors, server-side redirects and
  div click-hijacking.

### Fixed
- The isolated content script never ran because Chrome de-duplicates a
  content-script file used in both `MAIN` and isolated worlds; the shared core now
  ships as a distinct mirror (`guard-core.isolated.js`).
- Removed the impossible `location.*` patching that could never work on modern
  Chrome (`Location` properties are non-configurable).
- Meta refresh is now blocked *before insertion* instead of removed after the
  fact, which was too late for zero-delay refreshes.

## [2.0.0] — 2026-12-05

### Added
- Full rewrite: layered architecture (`guard-core`, `injected`, `content`,
  `service_worker`), Shadow-DOM approval panel, toast notifications, blocked
  activity log, declarativeNetRequest ad blocking, tab-level navigation guard.
- npm/Playwright end-to-end test suite running in real Chromium.

## [1.0.0] — 2026-12-04

### Added
- Initial release (legacy). Superseded by 2.0.0.
