<a href="https://rocconazzarelli-arch.github.io/Live-City/"><picture><source media="(prefers-color-scheme: dark)" srcset="demo/docs/cover-dark.webp"><img src="demo/docs/cover-light.webp" alt="A 3D map of Milan over a whole day: the crowded areas glow and fade as the hours pass" width="100%"></picture></a>

# LIVE CITY

An Expo / React Native app to explore places, events and crowd levels in Milan.

**[Try the web demo](https://rocconazzarelli-arch.github.io/Live-City/)**: it runs the crowd engine of this repository on simulated data. The
animation above comes from the same simulation.

The project keeps its crowd estimation strategies separate, so that they can be compared:

- **BestTime**: external provider, aggregated telemetry and observed history.
- **Mastercard transaction proxy**: aggregated, consented counts per venue, normalised on the history of the same merchant
  and never presented as a count of people (see [`docs/mastercard-transaction-crowd.md`](docs/mastercard-transaction-crowd.md)).
- **Hybrid**: LIVE CITY telemetry, scheduled mobility, events and history, with no dependency on BestTime.
- **Weather-aware forecast**: the observed baseline of the next three hours is corrected by the weather forecast, with
  hierarchical place/category coefficients. Weather is never presented as an observation of people.

Where the data comes from is part of the product: an estimate or a mobility signal is never presented as verified live
presence. The interface of the app is in Italian.

## How the crowd map is built

<picture><source media="(prefers-color-scheme: dark)" srcset="demo/docs/how-dark.svg"><img src="demo/docs/how-light.svg" alt="Four places of Milan with their crowd over the day; at 19:00 each spreads its crowd on a grid, the grid is smoothed and coloured, then the hours pass and the busy areas move across the city" width="100%"></picture>

The crowd in this animation is simulated, as in the [web demo](demo/README.md).

## Stack

- Expo SDK 57, React Native 0.86 and Expo Router
- TypeScript in strict mode
- `react-native-maps` for the map, the markers and the heat surfaces
- Supabase Postgres, RLS and Edge Functions
- Deno for the Crowd Engine tests

## Repository layout

```text
src/app/                 Expo Router routes and screens
src/components/          shared components and navigation
src/features/            code specific to one feature
src/lib/                 shared clients and integrations
supabase/functions/      Edge Functions, one folder per endpoint or job
supabase/migrations/     versioned SQL schema and RLS policies
tests/                   deterministic tests of the Crowd Engine
docs/                    architecture, privacy and operational runbooks
assets/                  versioned icons and splash screen
demo/                    web demo, published with GitHub Pages
```

The main responsibilities are described in [`docs/architecture.md`](docs/architecture.md), the rules for working together in
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Local setup

Expo SDK 57 needs Node.js 22.13 or later. Clone the repository in a path **without spaces**: some native Xcode and CocoaPods
scripts do not handle them correctly.

```bash
git clone https://github.com/rocconazzarelli-arch/live-city.git live-city
cd live-city
npm ci
cp .env.example .env
```

In `.env`, set only public values meant for the client:

```dotenv
EXPO_PUBLIC_FSQ_API_KEY=...
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
EXPO_PUBLIC_ENABLE_DEMO_HEATMAP=false
```

Every `EXPO_PUBLIC_*` variable ends up in the bundle. BestTime private keys, the Supabase service role and job
secrets must stay in the Supabase secrets, never in the client or in the repository.

## Run

For a quick check with Expo Go:

```bash
npx expo start --go --lan
```

For native features and tests on a device, use a development build:

```bash
npm run ios
npm run android
```

The demo heat map is off by default and cannot be included in a production build. To turn it on locally, set
`EXPO_PUBLIC_ENABLE_DEMO_HEATMAP=true`. The interface always labels it **SIMULAZIONE — dati non reali** (simulation, not
real data).

## Checks before a pull request

```bash
npm run check
```

It runs TypeScript, ESLint and the Deno tests of the Crowd Engine. To check the bundle as well:

```bash
npx expo export --platform ios --output-dir /tmp/live-city-ios-export
```

## Backend and data

Migrations are applied in timestamp order and must not be changed after they are published. Deployment is described in the
[release runbook](docs/production-rollout.md).

Reference documents:

- [Crowd Engine V1](docs/crowd-engine-v1.md)
- [Hybrid strategy](docs/hybrid-crowd-strategy.md)
- [Feature history and weather](docs/feature-history-v1.md)
- [Weather-adjusted crowd forecasts](docs/weather-adjusted-crowd.md)
- [Heat map and geolocation architecture](docs/location-heatmap-architecture.md)
- [Private beta readiness](docs/private-beta.md)

## Data states

- **Verified live**: a provider observation explicitly marked live, or a fresh k-anonymous telemetry cell.
- **Forecast**: history, events or mobility proxies, always identified as such.
- **Not available**: no invented number; markers stay neutral.
- **Demo**: a separate local dataset that can be enabled only in development.

## Licence

See [`LICENSE`](LICENSE).
