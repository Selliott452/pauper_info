# pauper-info

Tournament and casual play tracking for the Magic: The Gathering **Pauper** format.

- **Backend** - Spring Boot / Kotlin REST API (`:8080`), Postgres for storage.
- **Frontend** - React + Vite SPA (`frontend/`, dev server on `:5173`).

## What's in it

- **Tournaments** - Swiss pairing, standings with tiebreakers, a round timer,
  player drops, per-round result reporting, and a `/tournaments/latest` QR
  redirect that lands on the current round.
- **Competitors** - persistent players whose results aggregate into a career
  record across every event they enter.
- **Casual matches** - one-off games logged between players, with their own
  leaderboard and per-player pages.
- **Metagame** - the archetype breakdown of everything recorded, for tournaments
  and casual play separately, plus a page per archetype showing your win rate on
  it and who has played it.

An **archetype is just free text** recorded against a tournament player or a
casual match - there is no archetype table. `GET /api/archetypes` derives the list
from the names actually recorded, so the autocomplete grows as you use the app,
and names are matched case- and whitespace-insensitively.

## Prerequisites

- JDK 17+ and the Gradle wrapper (`./gradlew`). The build targets Java 17 through
  a Gradle toolchain, so a Java 17 JDK needs to be resolvable even if your default
  is newer.
- Postgres with a database named `pauper-db` (credentials `postgres` / `postgres`
  - see `src/main/resources/application.properties`), or an external database (see
  below).
- Node 20+ for the frontend.

## Running locally

All REST endpoints are served under the `/api` prefix.

1. **API** (runs Flyway migrations automatically on startup):
   ```bash
   ./gradlew bootRun       # serves on :8080
   ```

2. **Frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev             # serves on :5173, proxies /api to :8080
   ```

## Database: local vs. external

The API connects to local Postgres by default. To point it at an externally
hosted Postgres instead (both for local runs and for the deployed service),
activate the `external` Spring profile and supply the connection env vars.

- **Local Postgres (default):** nothing to configure - just `./gradlew bootRun`.
- **External DB from your machine:** copy `.env.external.example` to `.env.external`,
  fill in the values, then load it before running. For example:
  ```bash
  set -a; source .env.external; set +a
  ./gradlew bootRun
  ```
  Note the file is bash-formatted: values may be single-quoted, which `source`
  strips. A PowerShell loader has to strip those quotes itself, or the password
  arrives with them attached and authentication fails.
- **Deployed (Cloud Run):** set `SPRING_PROFILES_ACTIVE=external` plus the
  `EXTERNAL_DB_*` env vars on the service.

If your provider offers a pooled connection, use a **session-mode** endpoint
(typically port 5432), not a transaction-mode pooler - Hibernate and Flyway rely
on prepared statements / session state that transaction poolers don't support.
See `src/main/resources/application-external.properties`. The same applies to
`pg_dump`, which needs a session-mode connection to run at all.

You can also override the local datasource directly with `SPRING_DATASOURCE_URL`,
`SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD` without using a profile.

## Schema and migrations

Two Postgres schemas, independent of each other, each with its own migration:

- `tournament` - competitor, event, player, round, match (`R__tournament.sql`)
- `casual` - player, match (`R__casual.sql`)

Every migration is **repeatable** (`R__`) and idempotent, applied by an explicit
`FlywayConfig` bean on startup (Spring's Flyway auto-config is disabled).

To change the schema, **rewrite a migration in place - do not delete the file.**
Repeatable migrations re-run whenever their checksum changes, so an edit applies
itself on the next boot. Deleting a file instead orphans its already-applied rows
in `flyway_schema_history`, and Flyway validation can reject an applied migration
it cannot resolve locally, which stops the app booting. `R__init.sql` is a worked
example: it used to create a `metagame` schema that no longer exists, and now
drops it.

If you ever add a versioned migration, start at `V2__`. `FlywayConfig` enables
`baselineOnMigrate`, which baselines a non-empty schema at version 1 and would
silently skip a `V1__`.

## Deployment

Pushing to `main` deploys automatically, with path filters so each side only
redeploys when it changes:

- `.github/workflows/deploy-frontend.yml` (on `frontend/**`) - builds the SPA and
  publishes it to GitHub Pages. The custom domain lives in
  `frontend/public/CNAME`, and `VITE_API_BASE_URL` points the SPA at the API.
- `.github/workflows/deploy-backend.yml` (on `src/**`) - builds a container image
  with jib, pushes it to Artifact Registry, and deploys it to Cloud Run.

Because the deployed SPA calls the API cross-origin, the Cloud Run service needs
`APP_CORS_ALLOWED_ORIGINS` set to the site's origin. The required repository
variables and secrets are listed in the backend workflow's header comment.

## History

This started as a deck and card statistics site, built on scraped data from
Scryfall, Moxfield and mtgdecks. That half of the app - the card database, deck
browser, archetype classifier, scraping sidecar and the mana and life trackers -
was removed deliberately in December 2026 to leave just the play tracking above.
The code is in git history if it is ever wanted again.
