# LIVE CITY architecture

## Client

| Area | Main files | Responsibility |
| --- | --- | --- |
| BestTime map | `src/app/index.tsx` | Places, filters, markers, heat map, events and location opt-in |
| Hybrid map | `src/app/hybrid.tsx` | Reuses the map with the `hybrid` strategy |
| Transparency | `src/app/explore.tsx` | Health of the sources and privacy explanation |
| Social | `src/app/social.tsx` | Session, mutual follow, chat, blocks and reports |
| Social client | `src/lib/social-client.ts` | Authentication and Supabase social calls |
| Demo heat map | `src/features/map/demo-heatmap.ts` | Isolated fictional dataset, development only |

`src/app/index.tsx` is still a large screen. New features must not add to its responsibilities: gradually extract hooks
(`usePlaces`, `useAreaHeatmap`, `useLocationContribution`) and presentational components, without changing the contract of
the endpoints.

## Backend

| Function | Type | Purpose |
| --- | --- | --- |
| `places-read` | client API | Catalogue and crowd, with provenance |
| `events-read`, `events-create` | client API | Reading and creating events |
| `location-ingest` | client API | Ingestion of a quantised, opt-in cell |
| `area-heatmap-read` | client API | K-anonymous aggregated cells |
| `app-health` | client API | Freshness and state of the pipelines |
| `crowd-pipeline-refresh` | job | Orchestration of aggregates and crowd |
| `crowd-engine-refresh` | job | Prioritised BestTime refresh |
| `crowd-refresh` | job | Estimates from areas and history |
| `mobility-source-refresh` | job | Import of scheduled mobility |
| `hybrid-crowd-refresh` | job | Estimates without BestTime |
| `weather-ingest` | job | Hourly Open-Meteo weather and historical backfill |

Client functions verify the JWT; jobs use server-side secrets. The configuration is versioned in `supabase/config.toml`.

## Data flow

```text
Foursquare -> places -------------------------------> places-read
BestTime -> crowd_observations -> crowd_estimates --┤
Mastercard consented transactions -> 20m aggregates -┤
opt-in location -> area snapshots -> estimates -----┤-> app map
mobility + events + hybrid history -> hybrid estimates
Open-Meteo forecast -> bounded weather correction --> +1h/+2h/+3h forecasts
```

Raw observations cannot be read by the client. The area map exposes only aggregates above the configured privacy
threshold.

## Binding decisions

1. BestTime and Hybrid remain separate strategies.
2. No numeric fallback is presented as live data.
3. Historical forecasts need at least 12 observations over 3 days.
4. The real heat map needs at least 5 distinct sessions per cell.
5. The demo is compiled only in development and needs an explicit flag.
6. Weather changes only a future forecast: it is not a signal of presence, and cannot turn an estimate into live data.
