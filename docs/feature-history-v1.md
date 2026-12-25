# LIVE CITY: feature history (step 1 of the predictive model)

## Goal

The predictive model and the clustering of gatherings need history: daily, weekly and seasonal patterns can only be learned
from data collected over time. This step changes neither the Crowd Score nor the app: it starts to **save** what will be needed.

## What is saved

| Table | Granularity | Contents |
|---|---|---|
| `weather_observations` | 1 row per hour per location (V1: `milano`, Duomo) | temperature, apparent temperature, humidity, precipitation, rain, cloud cover, wind, WMO weather code, day/night, minutes of sunshine |
| `crowd_history` | 1 row per place every 20 minutes | final Crowd Score and all the signals used: historical forecast, BestTime (value, time of observation, stale), aggregated telemetry, event boost, fallback |

Weather has a `data_kind` field with precedence `forecast < analysis < reanalysis`: a forecast never overwrites data already
observed, and nothing overwrites the historical reanalysis. The rule lives in the SQL function `upsert_weather_observations`.

`crowd_history` contains only aggregates per place. Telemetry appears only above the privacy threshold of 5 sessions, also
enforced by a database constraint. Both tables have RLS enabled and no client policy.

Places without any signal (`isUnavailable`) are not written: their score of 0 is a placeholder, and would teach the model a
crowd level that was never observed.

BestTime does not provide the history of its live data, so it is rebuilt from `crowd_history`. Since the pipeline reuses the same
BestTime reading for several refreshes, the model must deduplicate with `besttime_observed_at`.

For now the Hybrid strategy (`hybrid_crowd_estimates`) is not stored as history.

### Why `crowd_signals` is not enough

`refresh_crowd_historical_slots()` computes averages over 90 days by reading `crowd_signals`, but
`purge_expired_location_telemetry()` deletes those signals 24 hours after `valid_until`. In practice the historical slots see only one
or two days of data and rarely reach the threshold of 12 samples over 3 days. `crowd_history` does not have this retention: a later step
can make the slots read from here (deduplicating BestTime with `besttime_observed_at`).

## Flow

```text
pg_cron every 20 min ──► crowd-pipeline-refresh
                          ├─ crowd-refresh      (BestTime, once an hour)
                          ├─ area-heatmap-refresh (k-anonymous telemetry)
                          ├─ weather-ingest     (Open-Meteo, once an hour)  ◄─ new
                          └─ crowd-engine-refresh
                                 ├─ crowd_estimates (as before)
                                 └─ crowd_history                           ◄─ new
```

An error in the weather or in writing the history does not stop the calculation of the estimates: it appears in the response
(`weather`, `stats.historyError`).

## Deployment

1. Apply the migration: `npx supabase db push` (`202610230014_feature_history_weather.sql`).
2. Publish the functions: `npx supabase functions deploy weather-ingest crowd-engine-refresh crowd-pipeline-refresh`.
3. First load of recent weather (2 past days + 3 of forecast):

   ```bash
   curl -X POST "https://qmskozzidachccwbtejd.supabase.co/functions/v1/weather-ingest" \
     -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
     -H "Content-Type: application/json" \
     -d '{"mode":"recent"}'
   ```

4. Historical backfill, at most 366 days per call. Starting from 2023 is recommended, to cover several seasons:

   ```bash
   for range in "2023-01-01 2023-12-31" "2024-01-01 2024-12-31" "2025-01-01 2025-12-31" "2026-01-01 2026-10-15"; do
     set -- $range
     curl -X POST "https://qmskozzidachccwbtejd.supabase.co/functions/v1/weather-ingest" \
       -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
       -H "Content-Type: application/json" \
       -d "{\"mode\":\"backfill\",\"startDate\":\"$1\",\"endDate\":\"$2\"}"
   done
   ```

   The Open-Meteo archive is a few days behind: hours not yet available are skipped, and covered by the hourly refresh.

5. Check after one hour of pipeline:

   ```sql
   select data_kind, count(*), min(observed_at), max(observed_at)
   from weather_observations group by data_kind;

   select bucket_start, count(*), count(besttime_score) as with_besttime
   from crowd_history group by bucket_start order by bucket_start desc limit 6;
   ```

## Open-Meteo licence

The free Open-Meteo API is reserved for non-commercial use (with daily limits on the calls). The commercial launch needs a paid plan:
setting the `OPEN_METEO_API_KEY` secret is enough for the function to switch to the `customer-*` hosts, with no change to the code. This must be
checked on the Open-Meteo website before the launch.

## Data growth

With 300 places, `crowd_history` grows by about 21,600 rows a day (about 8 million a year), manageable with the index on
`bucket_start`. Beyond a few tens of millions of rows, it is better to partition by month or to move closed months to an archive for training.

## Use in the model

The migration `202610270016_weather_adjusted_forecasts.sql` completes the next step:

- `refresh_crowd_historical_slots()` now reads the durable history, not the signals with short retention;
- the residual `observed − place/weekday/hour baseline` is associated with the weather actually observed;
- `weather_crowd_profiles` stores hierarchical effects by category and place;
- `places-read` applies the weather forecast only to the +1h, +2h and +3h predictions, showing baseline and correction separately.

Profiles are updated every night. Until the minimum thresholds are reached, conservative priors per category are used, always
labelled `cold_start`.
