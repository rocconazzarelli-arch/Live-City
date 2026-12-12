# Crowd Engine V2: observations and history

## Scope

The engine uses fresh BestTime live data or aggregated LIVE CITY telemetry as the current value. When neither is available, it can produce a forecast only from the history of real observations of the same place, at the same local hour and weekday. There is no longer a fixed profile per category.

The remote schema inspected on 22 September 2026 contained 101 places, 42 mapping rows, 19 cache rows, one event, and empty `crowd_signals`/`crowd_estimates` tables. The migration therefore completes the existing prototype tables in place and retains their legacy columns.

## Formula

For each place:

1. If the cached BestTime value is finite, available and fresh, it is the main live signal. An expired row weighs less and is discarded after 24 hours. `999`, null, closed or invalid values are ignored.
2. Opt-in telemetry contributes only above 5 aggregated sessions and within the freshness window.
3. Without a live signal, `crowd_historical_slots` provides a forecast only with at least 12 real observations over 3 days, for the same place, hour and weekday (Europe/Rome).
4. An event adds a cautious boost. The estimate combines the available signals and never generates a value from a generic profile.
5. Derive activity: `low < 25`, `medium < 50`, `high < 75`, otherwise `very_high`.
6. Compare with the previous estimate: `up` at `+8` or more, `down` at `-8` or less, otherwise `stable`.

A historical forecast is marked `metadata.isFallback = true`. If there is neither live data nor suitable history, it is marked `metadata.isUnavailable = true` and the client shows `Dato non disponibile` (data not available). Every estimate records its contributions and the version of the formula. Estimates expire after 30 minutes.

## Verifiable provenance

- The cache table stores `observation_mode`: only `live` becomes a current BestTime signal.
- `forecast` and `unknown` are excluded both from the engine and from the fallback of the public API. Existing cache rows start as `unknown`.
- The `crowd-refresh` adapter must write `observation_mode = 'live'` only after a successful response from the BestTime Live endpoint. A forecast response must write `forecast` or be ignored.
- The `crowd_historical_slots` tables are fed only by `observed` BestTime Live signals and aggregated LIVE CITY telemetry, deduplicated by source and timestamp. They receive no forecasts and no events.

## Failure behaviour

- The refresh function never contacts BestTime, so quota exhaustion and provider downtime cannot prevent a refresh.
- Missing, invalid, `999`, forecast, unknown, or older-than-24-hours provider rows are ignored.
- In their absence the engine may use only a sufficiently sampled observed-history slot; otherwise it returns unavailable.
- Stale provider rows retain their original observation time and receive reduced weight/confidence.
- An event cannot independently force a score to 100.
- A failed database read or write returns a non-2xx response and does not claim success.
- `crowd_signals` has RLS enabled and no client read policy. `crowd_estimates` exposes only non-expired aggregate rows; backend functions use the service role.

## API compatibility

`places-read` preserves `crowdScore`, `activityLevel`, `trend`, and `confidence`. It adds:

- `crowdSource`
- `crowdUpdatedAt`
- `crowdValidUntil`
- `crowdIsFallback`
- `crowdDataState` (`fresh`, `stale`, `fallback`, `unavailable`)
- `signalCount`

During rollout, only a usable `observation_mode = 'live'` row from `venue_crowd_cache` can be used if no engine estimate exists. The iPhone UI translates technical provenance into only `Dato live` (live data), `Stima` (estimate), or `Dato non disponibile` (not available).

## Deployment order

1. Apply `supabase/migrations/202609220001_crowd_engine_v1.sql` and `supabase/migrations/202609230005_observed_history_predictions.sql`.
2. Update the provider adapter so that only BestTime Live responses write `observation_mode = 'live'`; keep its quota at 100 priority venues/hour.
3. Deploy `crowd-engine-refresh` and `places-read`, then invoke the engine once.
4. Confirm engine stats distinguish `bestTimeSignals`, `telemetrySignals`, `historicalPredictionSignals`, and unavailable estimates.
5. After at least 12 observed samples across 3 days in the same slot, confirm a historical prediction is labelled `Stima`; otherwise confirm the API returns `Dato non disponibile`.

## BestTime Live adapter

`crowd-refresh` calls `POST https://besttime.app/api/v1/forecasts/live` server-side with an existing `venue_id`. It accepts a score only when `analysis.venue_live_busyness_available = true` and writes that row with `observation_mode = 'live'` and a one-hour expiry. The related forecast value is deliberately discarded.

The function requires `BESTTIME_PRIVATE_API_KEY` only in Supabase Edge Function secrets; it must never be copied into Expo variables or the client. It accepts only service-role calls from `crowd-pipeline-refresh`, enforces a limit of 100 venue requests, and reads the highest `venue_mappings.live_priority` rows first.

The map renders up to 30 individual places per category (150 at most with
`Tutti`). Presentation and provider capacity are intentionally separate: the
priority migration reserves 20 BestTime Live requests per category, keeping
the hourly provider budget at 100. The remaining visible places can show only
LIVE CITY aggregate telemetry, a clearly labelled historical prediction, or
`Dato non disponibile`.

## Next architecture slice

Supabase Auth, profiles, event ownership/moderation, and verified business claims remain a separate milestone. Event creation should later add `created_by`, publication state, and owner-scoped RLS. A business claim must stay pending until a real verification process completes; role assignment alone must never prove ownership.
