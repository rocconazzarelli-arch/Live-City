# LIVE CITY: geolocation, heat map and capacity

## State of the data shown

The map must always distinguish three cases:

- **live**: fresh BestTime data, or LIVE CITY telemetry aggregated from at least 5 anonymous sessions;
- **estimate**: a forecast obtained from stored live observations of that same place, weekday and hour; or an event or a stale provider, always
  explicitly labelled;
- **not available**: no usable signal.

The heat surface uses cells of about 300–400 metres obtained from the Crowd Scores of the places. On Apple Maps, `react-native-maps` does not enable the
`Heatmap` overlay, so the client uses two concentric translucent circles per cell. This is native rendering, works in the iOS simulator and does not need
Google Maps.

## End-to-end flow

```text
foreground position (opt-in)
        │  at most 1 upload / 5 min, or a significant movement
        ▼
location-ingest
        │  validates UUID, coordinates, accuracy and Milan area
        ▼
location_observations (raw, 24 hours)
        │
        ├──► place_presences (candidate/confirmed visit, 7 days)
        │
        ▼
crowd_snapshots (aggregated 15-minute window, recomputed every 20)
        │  privacy threshold: at least 5 distinct sessions
        ├──► crowd_place_profiles
        └──► crowd_historical_slots (only real BestTime live and telemetry)
        ▼
crowd-engine-refresh
        │  BestTime Live + telemetry + events + observed history
        ▼
crowd_estimates
        │
        ▼
places-read → markers and heat surface
```

`area-heatmap-refresh` calls `refresh_crowd_area_snapshots()` at the start of every pipeline and groups the observations into geographic cells of about 400
metres. `area-heatmap-read` returns only cells with at least 5 distinct sessions: these areas do not depend on a venue being in the catalogue, and make it possible
to show crowds in parks, streets, squares or areas without markers. The crowd engine can use only the same publishable snapshot of the cell, never the raw
`location_observations`.

The coordinated refresh runs every 20 minutes. The app reads places and events again at the same rate while it stays open.

## BestTime policy

BestTime is a complementary source, not a requirement for the map to work:

- at most **100 priority venues** in the provider cycle;
- BestTime refresh at most **once an hour**; the data is reused by the pipeline and by the app in the following 20-minute refreshes;
- a venue is shown as live only if BestTime returns a fresh, available signal, or if LIVE CITY telemetry exceeds the privacy threshold;
- if the provider is out of quota, slow or unavailable, the pipeline continues with telemetry. Without a live signal, it can use only the history of the same
  place, with at least 12 observations over 3 days; otherwise it returns **not available**;
- before increasing the coverage, matches and live availability are audited: the technical capacity of the provider does not mean guaranteed coverage for every
  place.

## Consent and privacy

- No location request at launch.
- The crosshair button explains the purpose before the system prompt.
- **When In Use** authorisation only; no background collection in V1.
- The identifier is a random UUID created for the session, not linked to a name, an email or an account.
- The client does not send points outside the Milan area and ignores readings with an accuracy worse than 250 metres. The server uses a stricter threshold to
  confirm the presence at a place.
- Raw observations expire after 24 hours, presences after 7 days.
- The UI never exposes coordinates or individual sessions: a signal becomes live only with at least 5 distinct sessions.
- The geographic heat map exposes only the centre and the intensity of a cell, never the coordinates of the observations or a count below the threshold.

Before public distribution the project needs a privacy policy that can be read in the app, a record of processing activities, a documented legal basis and a process for
withdrawal and deletion. Pseudonymisation reduces the risk but does not make a position anonymous at the source.

## Capacity and growth

With the client limit of one upload every 5 minutes, 10,000 simultaneous foreground users produce a theoretical maximum of about 2,000 observations per minute. The
real figure is lower because of opt-in, app in the foreground, accuracy and geofence.

V1 uses indexes on time, session and place. The recommended operating thresholds are:

- up to about 1 million observations a day: current indexed table and hourly retention;
- above that: daily partitioning of `location_observations`, batch ingestion and an asynchronous queue;
- heat map calculation: read only aggregated snapshots, never the raw table;
- public API: rate limit per installation/IP, maximum payload and anti-replay protection;
- monitoring: p95 ingestion below 5 seconds, snapshot delay below 25 minutes, pipeline success above 99%, number of cells below the privacy threshold.

The current matching looks for nearby places. With a much larger catalogue it should be replaced by PostGIS (`geography` + GiST index and `ST_DWithin`), so that the
cost does not grow linearly with all the places.

## Reliability of the predictions

A forecast does not become reliable because it is updated often. To measure it, both forecast and observed value must be saved, and then MAE, bias and coverage
computed by category and time slot. The recommended release rules are:

- do not show high confidence without a fresh live signal;
- use telemetry only above the privacy threshold;
- automatically reduce the weight of the provider with age;
- do not use category baselines or invented values to fill the gaps;
- recalibrate the historical slots only after at least 12 live observations over 3 days.

## Catalogue sources

The initial Foursquare catalogue is extended additively up to 300 real places with OpenStreetMap. Records keep `catalog_source` and `source_place_id`, and the UI shows
the attribution `© OpenStreetMap contributors`. No fictional places are created to reach the target.
