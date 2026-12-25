/**
 * Crowd engine of the demo. Runs the app's own modules (simulated field, peaks,
 * isolines) off the main thread, on a finer grid than the app, and turns the
 * density field into a high-resolution heat image.
 */
import {
  generateDemoCrowdField,
} from '@app/features/map/focus-zones/demo-crowd-field';
import { METERS_PER_DEGREE_LATITUDE, metersPerDegreeLongitude, type CrowdGrid, type ZoneActivity } from '@app/features/map/focus-zones/crowd-grid';
// blurField and dilateField are exported at build time (see build.mjs), so the
// heat image and the outlines come from exactly the same smoothed terrain.
import { blurField, buildFocusZones, dilateField, type FocusDetail, type FocusPeak } from '@app/features/map/focus-zones/focus-zones';

export type Level = 'city' | 'district' | 'street';

/** The app's three detail levels (80, 40 and 20 m cells) with cells 2.5 times smaller. */
const DETAIL: Record<Level, FocusDetail & { upscale: number }> = {
  city: {
    cellSizeMeters: 32, peakSpreadMeters: 64, fieldSmoothingMeters: 42,
    outlineSmoothingMeters: 30, vertexSpacingMeters: 8, minRingAreaSquareMeters: 7_000, upscale: 4,
  },
  district: {
    cellSizeMeters: 18, peakSpreadMeters: 18, fieldSmoothingMeters: 22,
    outlineSmoothingMeters: 14, vertexSpacingMeters: 4, minRingAreaSquareMeters: 2_000, upscale: 3,
  },
  street: {
    cellSizeMeters: 8, peakSpreadMeters: 0, fieldSmoothingMeters: 12,
    outlineSmoothingMeters: 8, vertexSpacingMeters: 2.5, minRingAreaSquareMeters: 500, upscale: 3,
  },
};

/** Closest level: only this far from the centre of the view is simulated. */
const STREET_REACH_METERS = 1900;
const STREET_FADE_METERS = 350;

type Venue = { id: string; lat: number; lng: number };
type ZonesRequest = { type: 'zones'; id: number; now: number; hour: number | null; level: Level; center: { lat: number; lng: number }; activity: ZoneActivity | null; venues: Venue[] };
type CurveRequest = { type: 'curve'; id: number; now: number; lat: number; lng: number };
type RankRequest = { type: 'rank'; id: number; now: number; hour: number | null };

/* Yellow → orange → red, the app's ramp, with no steps in between. */
const STOPS: [score: number, r: number, g: number, b: number, alpha: number][] = [
  [26, 255, 226, 120, 0],
  [38, 255, 222, 100, 0.22],
  [45, 255, 214, 66, 0.4],
  [56, 255, 170, 48, 0.54],
  [65, 255, 120, 42, 0.64],
  [75, 250, 84, 52, 0.71],
  [83, 241, 62, 74, 0.77],
  [100, 212, 30, 72, 0.86],
];
const LUT_SIZE = 1024;
const LUT = (() => {
  const lut = new Uint32Array(LUT_SIZE + 1);
  for (let i = 0; i <= LUT_SIZE; i += 1) {
    const score = (i / LUT_SIZE) * 100;
    if (score < STOPS[0][0]) continue;
    let k = 0;
    while (k < STOPS.length - 2 && score > STOPS[k + 1][0]) k += 1;
    const a = STOPS[k];
    const b = STOPS[k + 1];
    const t = Math.min(1, (score - a[0]) / (b[0] - a[0]));
    const mix = (n: 1 | 2 | 3 | 4) => a[n] + (b[n] - a[n]) * t;
    lut[i] = ((Math.round(mix(4) * 255) << 24) | (Math.round(mix(3)) << 16) | (Math.round(mix(2)) << 8) | Math.round(mix(1))) >>> 0;
  }
  return lut;
})();

/** Catmull-Rom upsampling of the field (not of the colours), then colouring. */
function paintHeat(grid: CrowdGrid, field: Float32Array, k: number) {
  const { rows, cols } = grid;
  const width = (cols - 1) * k + 1;
  const height = (rows - 1) * k + 1;
  const weights = Array.from({ length: k }, (_, s) => {
    const t = s / k;
    return [
      ((-t + 2) * t - 1) * t / 2,
      ((3 * t - 5) * t * t + 2) / 2,
      ((-3 * t + 4) * t + 1) * t / 2,
      ((t - 1) * t * t) / 2,
    ];
  });
  const wide = new Float32Array(width * rows);
  for (let row = 0; row < rows; row += 1) {
    const base = row * cols;
    for (let x = 0; x < width; x += 1) {
      const c = (x / k) | 0;
      const w = weights[x - c * k];
      wide[row * width + x] = field[base + Math.max(0, c - 1)] * w[0] + field[base + c] * w[1]
        + field[base + Math.min(cols - 1, c + 1)] * w[2] + field[base + Math.min(cols - 1, c + 2)] * w[3];
    }
  }
  const pixels = new Uint32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const r = (y / k) | 0;
    const w = weights[y - r * k];
    const r0 = Math.max(0, r - 1) * width;
    const r1 = r * width;
    const r2 = Math.min(rows - 1, r + 1) * width;
    const r3 = Math.min(rows - 1, r + 2) * width;
    const out = (height - 1 - y) * width; // north on top
    for (let x = 0; x < width; x += 1) {
      const value = wide[r0 + x] * w[0] + wide[r1 + x] * w[1] + wide[r2 + x] * w[2] + wide[r3 + x] * w[3];
      if (value >= STOPS[0][0]) pixels[out + x] = LUT[Math.min(LUT_SIZE, (value * LUT_SIZE / 100) | 0)];
    }
  }
  return { width, height, pixels };
}

/** Strongest density within `radius` meters: what a venue "feels" around it. */
function scoreAround(grid: CrowdGrid, field: Float32Array, lat: number, lng: number, radius: number) {
  const row = (lat - grid.originLatitude) / grid.latitudeStep;
  const col = (lng - grid.originLongitude) / grid.longitudeStep;
  const dr = radius / METERS_PER_DEGREE_LATITUDE / grid.latitudeStep;
  const dc = radius / metersPerDegreeLongitude(lat) / grid.longitudeStep;
  let best = 0;
  for (let r = Math.max(0, Math.ceil(row - dr)); r <= Math.min(grid.rows - 1, row + dr); r += 1) {
    for (let c = Math.max(0, Math.ceil(col - dc)); c <= Math.min(grid.cols - 1, col + dc); c += 1) {
      best = Math.max(best, field[r * grid.cols + c]);
    }
  }
  return Math.round(best);
}

/** Lowers the field towards the edges, so that nothing is cut by a straight line. */
function fadeEdges(grid: CrowdGrid, cellSizeMeters: number) {
  const reach = STREET_FADE_METERS / cellSizeMeters;
  const ease = (cells: number) => { const t = Math.min(1, cells / reach); return t * t * (3 - 2 * t); };
  const fields = [grid.values, ...Object.values(grid.layers ?? {})];
  for (let row = 0; row < grid.rows; row += 1) {
    const vertical = ease(Math.min(row, grid.rows - 1 - row));
    for (let col = 0; col < grid.cols; col += 1) {
      const k = vertical * ease(Math.min(col, grid.cols - 1 - col));
      if (k < 1) for (const field of fields) field![row * grid.cols + col] *= k;
    }
  }
}

function zones(request: ZonesRequest) {
  const detail = DETAIL[request.level];
  const street = request.level === 'street';
  const reachLat = STREET_REACH_METERS / METERS_PER_DEGREE_LATITUDE;
  const reachLng = STREET_REACH_METERS / metersPerDegreeLongitude(request.center.lat);
  const { grid, localHour, sunsetHour } = generateDemoCrowdField(new Date(request.now), {
    hourOverride: request.hour ?? undefined,
    cellSizeMeters: detail.cellSizeMeters,
    bounds: street ? {
      south: request.center.lat - reachLat, north: request.center.lat + reachLat,
      west: request.center.lng - reachLng, east: request.center.lng + reachLng,
    } : undefined,
  });
  if (street) fadeEdges(grid, detail.cellSizeMeters);
  const { peaks: found, contours } = buildFocusZones(grid, { activity: request.activity, detail, localHour, sunsetHour });
  const peaks = found.map(withPlainName);
  const source = request.activity ? grid.layers![request.activity]! : grid.values;
  const field = blurField(grid, dilateField(grid, source, detail.peakSpreadMeters), detail.fieldSmoothingMeters);
  const heat = paintHeat(grid, field, detail.upscale);
  const venues = Object.fromEntries(request.venues.map((v) => [v.id, scoreAround(grid, grid.values, v.lat, v.lng, 60)]));
  const bounds = {
    west: grid.originLongitude,
    south: grid.originLatitude,
    east: grid.originLongitude + (grid.cols - 1) * grid.longitudeStep,
    north: grid.originLatitude + (grid.rows - 1) * grid.latitudeStep,
  };
  return { id: request.id, type: 'zones', peaks, contours, heat, bounds, venues, localHour, sunsetHour, level: request.level };
}

/** "Brera 2" is a second spot of Brera: same name, and no tag of its own. */
function withPlainName(peak: FocusPeak): FocusPeak {
  const name = peak.name.replace(/ \d+$/, '');
  return name === peak.name ? peak : { ...peak, name, isPrimary: false };
}

/** Crowd around one point for each hour of the day, and how many stand still. */
function curve(request: CurveRequest) {
  const spanLat = 130 / METERS_PER_DEGREE_LATITUDE;
  const spanLng = 130 / metersPerDegreeLongitude(request.lat);
  const bounds = { south: request.lat - spanLat, north: request.lat + spanLat, west: request.lng - spanLng, east: request.lng + spanLng };
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const { grid } = generateDemoCrowdField(new Date(request.now), { hourOverride: hour, bounds, cellSizeMeters: 26 });
    const centre = Math.floor(grid.rows / 2) * grid.cols + Math.floor(grid.cols / 2);
    const share = grid.stationaryShare?.[centre];
    return {
      score: scoreAround(grid, grid.values, request.lat, request.lng, 60),
      still: share !== undefined && Number.isFinite(share) ? share : null,
    };
  });
  return { id: request.id, type: 'curve', hours };
}

/** The busiest places in the whole city, whatever the map is showing. */
function rank(request: RankRequest) {
  const detail = DETAIL.city;
  const { grid, localHour, sunsetHour } = generateDemoCrowdField(new Date(request.now), {
    hourOverride: request.hour ?? undefined, cellSizeMeters: detail.cellSizeMeters,
  });
  const { peaks } = buildFocusZones(grid, { activity: null, detail, localHour, sunsetHour });
  return { id: request.id, type: 'rank', peaks: peaks.map(withPlainName).filter((peak) => peak.isPrimary).slice(0, 10) };
}

const post = (message: unknown, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = (event: MessageEvent<ZonesRequest | CurveRequest | RankRequest>) => {
  const request = event.data;
  if (request.type === 'curve') return post(curve(request));
  if (request.type === 'rank') return post(rank(request));
  const started = performance.now();
  const result = zones(request);
  return post({ ...result, ms: performance.now() - started }, [result.heat.pixels.buffer]);
};
