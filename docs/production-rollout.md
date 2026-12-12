# LIVE CITY: release runbook

This repository is set up for a gradual release. Never mark data as live until every check of the corresponding phase is green.

## 1. Publish the backend

Log in to the correct Supabase project, then apply the migrations in order and deploy the functions:

```sh
npx supabase login
npx supabase link --project-ref qmskozzidachccwbtejd
npx supabase db push
npx supabase functions deploy places-read events-read location-ingest area-heatmap-read area-heatmap-refresh app-health
npx supabase functions deploy crowd-refresh crowd-engine-refresh crowd-pipeline-refresh
npx supabase functions deploy mobility-source-refresh hybrid-crowd-refresh
npx supabase functions deploy weather-ingest mastercard-transaction-ingest mastercard-transaction-refresh
```

The deployment is deliberately separate from the client: without an authorised Supabase access token, it must not be run from a development machine.

## 2. Configure the real sources

Set these only in the Supabase secrets, never in the `.env` of the client:

- `BESTTIME_PRIVATE_API_KEY`: BestTime private key;
- `MASTERCARD_INGEST_SECRET`: authenticates the verified Mastercard gateway;
- `MASTERCARD_TRANSACTION_HASH_SALT`: pseudonymises the transaction references before they are temporarily stored;
- `CROWD_PIPELINE_SECRET`: secret used by the scheduled job;
- `OPEN_METEO_API_KEY`: needed for commercial use and for the backfill on the appropriate Open-Meteo plan; in development the function can use the free endpoint;
- `LOCATION_SESSION_HASH_SALT`: at least 32 random characters, used to create irreversible daily pseudonyms of the authenticated testers;
- the standard variables `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, managed by the Edge Function environment.

The publishable key remains the only Supabase value in the client. Before exposing BestTime, check that the pipeline selects at most 100 venues by `live_priority`, at
most once an hour.

## 3. Milan audit (before the public release)

For at least seven days, collect and check:

- the percentage of BestTime venues with an observation that is really live;
- the p95 age of the cache and the success of the job every 20 minutes;
- heat map coverage only with at least 5 distinct sessions per cell;
- the error of the forecasts against later observations (MAE, bias, coverage);
- the MAE of the historical baseline against the MAE of the weather-adjusted forecast, separately by category, horizon and weather condition;
- client and Edge Function errors, without coordinates or tokens in the logs.

Do not raise the limit above 100 venues until the audit shows sustainable coverage, accuracy and cost.

## 4. Privacy and social safety

Before the public beta, publish a privacy policy that can be reached from the app and document:

- purpose, legal basis, retention and privacy contact for geolocation;
- foreground opt-in, immediate withdrawal and deletion of the data within the declared times;
- moderation of `user_reports`, user blocks and response times;
- tests of the RLS policies with two real accounts: follow, chat, block and report.

## 5. Build quality gate

Run locally before every build:

```sh
npx tsc --noEmit
npx expo lint
npm run test:backend
npx expo export --platform ios --output-dir /tmp/live-city-ios-export
```

Then check the flow on a physical device: location consent, withdrawal, map with clusters, data transparency screen, magic link login, mutual follow, chat and
block.

## 6. Rollout

1. Internal beta with the BestTime provider disabled and opt-in telemetry.
2. Beta limited to Milan, with BestTime on the priority venues.
3. Daily monitoring of data, privacy and costs.
4. Controlled extension only after metrics have been stable for at least a week.
