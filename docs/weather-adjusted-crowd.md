# LIVE CITY: crowd forecasts corrected by the weather

## Principle

Weather does not measure people. LIVE CITY uses it only to correct the historical baseline of a place over the next three hours:

```text
forecast = place/weekday/hour baseline + learned weather correction
```

BestTime Live, aggregated telemetry and Mastercard transactions keep contributing to the current reading with their own provenance. The weather
forecast does not change that reading and does not make it "live".

## Features

Open-Meteo observations are turned into conditions that can be interpreted:

- rain and heavy rain;
- perceived heat or cold;
- strong wind;
- weather favourable to outdoor activities.

The cold-start effects differ for `outdoor`, `aperitivo`, `food`, `nightlife` and `culture`. They are limited between -25 and +15 points, so that the
weather does not dominate the baseline.

## Hierarchical learning

Every night `refresh_weather_crowd_profiles()` compares the observed Crowd Score with the baseline of the same place, weekday and hour. It uses only
non-fallback rows with BestTime Live or LIVE CITY telemetry; declared events and forecasts never become training targets.

Order of preference:

1. profile of the place: at least 30 windows and 7 days;
2. profile of the category: at least 60 windows and 10 days;
3. conservative cold-start prior.

A single weather effect is learned only with at least 8 samples over 3 days. Young coefficients are shrunk towards the prior, so that one anomalous week
cannot suddenly reverse the model.

## API contract

Every `crowdForecast` item returned by `places-read` includes:

- `score`: final forecast;
- `baselineScore`: historical forecast before the weather;
- `weatherAdjustment`: points added or subtracted;
- `weatherSummary`: short explanation;
- `weatherModel`: `learned_place`, `learned_category`, `cold_start` or `neutral`;
- `weatherDataKind`: forecast/analysis/reanalysis provenance;
- `sampleCount` and `distinctDays`: evidence behind the baseline.

Confidence is reduced when the correction uses the cold start, and grows only with learned profiles and a mature enough baseline.

## Operations

1. Run the migrations up to `202610270016`.
2. Publish `weather-ingest`, `crowd-pipeline-refresh`, `crowd-engine-refresh`, `places-read` and `app-health`.
3. Load the recent weather and, if the Open-Meteo plan allows it, the backfill described in `feature-history-v1.md`.
4. Run once:

   ```sql
   select public.refresh_crowd_historical_slots();
   select public.refresh_weather_crowd_profiles();
   ```

5. Check `app-health.weather` and compare, with backtests over time, the MAE of the corrected model against the baseline alone.

The cold-start profile makes the behaviour visible right away, but a correction counts as learned only after the thresholds given above.
