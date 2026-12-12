# Contributing to LIVE CITY

## Git workflow

1. Update `main` and create a short branch: `feature/...`, `fix/...` or `docs/...`.
2. Keep every commit focused and describe it with a verb in the imperative.
3. Do not work directly on `main` when the change needs a review.
4. Open a pull request explaining behaviour, data sources, tests and privacy impact.
5. Run `npm run check` before pushing.

Never include `.env`, tokens, database dumps, individual coordinates, generated native folders (`ios/`, `android/`) or
output under `tmp/`.

## Code conventions

- Strict TypeScript; avoid `any` except at validated external boundaries.
- Components and types in `PascalCase`, functions and variables in `camelCase`, global constants in
  `SCREAMING_SNAKE_CASE`.
- Routes stay thin; reusable logic and datasets go in `src/features` or `src/lib`.
- Every remote call must handle timeouts and errors without showing technical overlays to the user.
- A crowd value must carry its source, timestamp, freshness, confidence and state (`fresh`, `stale`, `fallback`,
  `unavailable`).
- Do not use the category, the colour or the size of a marker to invent crowdness.

## Database and Edge Functions

- Create a new migration for every change; do not rewrite migrations already applied.
- Apply RLS to every table the client can read.
- Use the service role only in Edge Functions, never in the Expo bundle.
- Jobs that are not public must verify their secret before doing any work.
- Log technical identifiers and aggregated metrics, not precise coordinates or tokens.

## Privacy and provenance

Changes to telemetry and geolocation must preserve the opt-in, the local quantisation, the k-anonymity threshold and the
documented retention. Demo data, forecasts, scheduled mobility and declared participants are not live foot traffic, and
must be labelled distinctly in the API and in the UI.

## Pull request checklist

- [ ] `npm run check` is green.
- [ ] No secret or local artefact is included.
- [ ] Migrations and new variables are documented.
- [ ] Empty states, errors and expired data are handled.
- [ ] The provenance of the data is visible and correct.
- [ ] The privacy impact has been assessed.
