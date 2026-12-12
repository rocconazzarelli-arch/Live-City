# LIVE CITY Hybrid: telemetry, mobility, events and history

## Purpose

`Hybrid` is a separate variant of the app. It does not replace the Home based on the BestTime pipeline, and reads neither the cache nor
the key of the provider. In the app it is available as a fourth tab, so that the two strategies can be compared without overwriting each other's
results.

## Sources and meaning

- **LIVE CITY telemetry**: live data only when a cell of about 400 metres contains at least 5 distinct opt-in sessions in the recent window. It is
  the only Hybrid signal shown as verified live presence.
- **Scheduled mobility**: an index of pressure computed from the amount of public transport planned at the stops of the cell. It uses the official
  datasets of the Municipality of Milan/AMAT for stops and timetables of surface and metro lines. It is a proxy for forecasting, not a count of
  people.
- **Events**: a cautious, limited boost derived from editorial or user-created events and from the declared number of participants. It remains a
  forecast.
- **History**: the average per place, weekday and hour, built only from observed LIVE CITY telemetry. It needs at least 12 samples over 3 days and
  does not include BestTime observations.

## Flow

```text
location-ingest -> crowd_area_snapshots ----------┐
                                                   │
Milan/AMAT open data -> mobility-source-refresh --┼-> hybrid-crowd-refresh
                                                   │       │
events + hybrid_historical_slots -----------------┘       v
                                              hybrid_crowd_estimates
                                                       │
                                      places-read?strategy=hybrid
```

Hybrid estimates are stored in `hybrid_crowd_estimates`; the BestTime pipeline keeps writing to `crowd_estimates`. The Hybrid refresh runs at
minutes 7, 27 and 47, after the normal aggregation of the cells. The mobility source is synchronised every night. The official datasets change
much less often, so the daily refresh mainly serves to detect new versions without needing a Mac switched on.

## Heat map rendering

- warm yellow/red/purple surface: real aggregated telemetry;
- turquoise surface: scheduled mobility;
- blue surface: forecasts from events.

Every card keeps its provenance, and never presents mobility or declared participants as live foot traffic.

## Deployment

```bash
npx supabase db push
npx supabase functions deploy mobility-source-refresh hybrid-crowd-refresh places-read area-heatmap-read
```

After the deployment, run a first mobility synchronisation and a first Hybrid refresh from the Supabase dashboard or with an authenticated
service-role request.

## Official datasets

- ATM surface stops and timetables, Municipality of Milan, CC BY 4.0.
- ATM metro stops and timetables, Municipality of Milan, CC BY 4.0.

The model uses the number of trips scheduled per time slot and normalises the intensity of a cell against the 90th percentile of the same slot. This
measures the mobility on offer, not the actual demand or the number of passengers.
