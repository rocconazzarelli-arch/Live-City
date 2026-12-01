/**
 * Regular latitude/longitude grid of street-level crowd density.
 *
 * Every cell holds a 0–100 density score for people outdoors (streets, squares,
 * parks, venues). Residential presence is never part of the field. Optional
 * per-activity layers split the same density by type of concentration, so the
 * map can isolate e.g. only aperitivo crowds.
 */

export type ZoneActivity =
  | 'aperitivo'
  | 'food'
  | 'nightlife'
  | 'outdoor'
  | 'culture';

export const ZONE_ACTIVITIES: readonly ZoneActivity[] = [
  'aperitivo',
  'food',
  'nightlife',
  'outdoor',
  'culture',
];

export type CrowdGrid = {
  /** Latitude of row 0. Rows grow northwards. */
  originLatitude: number;
  /** Longitude of column 0. Columns grow eastwards. */
  originLongitude: number;
  latitudeStep: number;
  longitudeStep: number;
  rows: number;
  cols: number;
  /** Row-major density scores, 0–100. */
  values: Float32Array;
  /** Row-major density scores per activity, 0–100, when the source knows them. */
  layers?: Partial<Record<ZoneActivity, Float32Array>>;
  /**
   * Row-major share of people standing still, 0–1, when the source knows it;
   * NaN in cells without a signal. See gathering-kind.ts.
   */
  stationaryShare?: Float32Array;
};

export type GridBounds = {
  south: number;
  north: number;
  west: number;
  east: number;
};

export function createEmptyGrid(bounds: GridBounds, cellSizeMeters: number): CrowdGrid {
  const latitudeStep = cellSizeMeters / METERS_PER_DEGREE_LATITUDE;
  const midLatitude = (bounds.south + bounds.north) / 2;
  const longitudeStep = cellSizeMeters / metersPerDegreeLongitude(midLatitude);
  const rows = Math.max(2, Math.ceil((bounds.north - bounds.south) / latitudeStep) + 1);
  const cols = Math.max(2, Math.ceil((bounds.east - bounds.west) / longitudeStep) + 1);

  return {
    originLatitude: bounds.south,
    originLongitude: bounds.west,
    latitudeStep,
    longitudeStep,
    rows,
    cols,
    values: new Float32Array(rows * cols),
  };
}

export function cellLatitude(grid: CrowdGrid, row: number): number {
  return grid.originLatitude + row * grid.latitudeStep;
}

export function cellLongitude(grid: CrowdGrid, col: number): number {
  return grid.originLongitude + col * grid.longitudeStep;
}

export const METERS_PER_DEGREE_LATITUDE = 111_320;

export function metersPerDegreeLongitude(latitude: number): number {
  return METERS_PER_DEGREE_LATITUDE * Math.cos((latitude * Math.PI) / 180);
}

/** Planar distance in meters, accurate enough at city scale. */
export function distanceMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const dy = (latitudeA - latitudeB) * METERS_PER_DEGREE_LATITUDE;
  const dx = (longitudeA - longitudeB) * metersPerDegreeLongitude((latitudeA + latitudeB) / 2);
  return Math.hypot(dx, dy);
}

/**
 * Splats sparse aggregated cells (e.g. the privacy-safe backend heatmap) onto a
 * grid as soft gaussians, so they can go through the same focus-zone pipeline
 * as a dense field. Overlapping cells keep the strongest value, not the sum,
 * because each input score is already a density.
 *
 * Venues are different: each one is a separate crowd, so nearby venues add up
 * (two busy bars 20 m apart make a busier street than either alone). Their
 * contributions are summed and then saturated so the field stays within 0–100.
 * The saturation must not hide a lone venue, though: the venue field is never
 * lower than the strongest single venue reaching the cell (a bar at 75 stays
 * 75). The final value is the larger of the density field and the venue field.
 */
export type ScoredPoint = {
  latitude: number;
  longitude: number;
  score: number;
  radius: number;
  /** Share of stationary sessions in the cell, 0–1, when published. */
  stationaryShare?: number | null;
  /** 'density' (default): overlaps keep the max. 'venue': overlaps add up. */
  kind?: 'density' | 'venue';
};

/** Summed venue crowd at which the field reaches ~63 of 100. */
export const VENUE_SUM_SATURATION = 70;

/** Maps a summed venue crowd (0…∞) to a 0–100 score that never overflows. */
export function saturatedVenueSum(sum: number): number {
  if (!(sum > 0)) return 0;
  return 100 * (1 - Math.exp(-sum / VENUE_SUM_SATURATION));
}

export function gridFromScoredPoints(
  points: readonly ScoredPoint[],
  cellSizeMeters = 90,
): CrowdGrid | null {
  if (points.length === 0) return null;

  const margin = Math.max(...points.map((point) => point.radius)) * 2.5;
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const midLatitude = latitudes.reduce((sum, value) => sum + value, 0) / latitudes.length;
  const latitudeMargin = margin / METERS_PER_DEGREE_LATITUDE;
  const longitudeMargin = margin / metersPerDegreeLongitude(midLatitude);
  const grid = createEmptyGrid(
    {
      south: Math.min(...latitudes) - latitudeMargin,
      north: Math.max(...latitudes) + latitudeMargin,
      west: Math.min(...longitudes) - longitudeMargin,
      east: Math.max(...longitudes) + longitudeMargin,
    },
    cellSizeMeters,
  );

  const hasStationarity = points.some((point) => isShare(point.stationaryShare));
  const cellCount = grid.rows * grid.cols;
  const stationaryShare = hasStationarity ? new Float32Array(cellCount).fill(Number.NaN) : null;
  const venueSum = new Float32Array(cellCount);
  const venueMax = new Float32Array(cellCount);
  const shareSum = hasStationarity ? new Float32Array(cellCount) : null;
  const shareWeight = hasStationarity ? new Float32Array(cellCount) : null;
  const metersPerLongitude = metersPerDegreeLongitude(midLatitude);

  // Each point only touches the cells within its reach (4 sigma), so many
  // small venue points stay cheap on a fine grid.
  for (const point of points) {
    const sigma = Math.max(point.radius, 1) / 1.6;
    const reach = sigma * 4;
    const score = Math.min(Math.max(point.score, 0), 100);
    const rowCenter = (point.latitude - grid.originLatitude) / grid.latitudeStep;
    const colCenter = (point.longitude - grid.originLongitude) / grid.longitudeStep;
    const rowReach = reach / METERS_PER_DEGREE_LATITUDE / grid.latitudeStep;
    const colReach = reach / metersPerLongitude / grid.longitudeStep;
    const rowStart = Math.max(0, Math.floor(rowCenter - rowReach));
    const rowEnd = Math.min(grid.rows - 1, Math.ceil(rowCenter + rowReach));
    const colStart = Math.max(0, Math.floor(colCenter - colReach));
    const colEnd = Math.min(grid.cols - 1, Math.ceil(colCenter + colReach));

    for (let row = rowStart; row <= rowEnd; row += 1) {
      const latitude = cellLatitude(grid, row);
      for (let col = colStart; col <= colEnd; col += 1) {
        const distance = distanceMeters(latitude, cellLongitude(grid, col), point.latitude, point.longitude);
        if (distance > reach) continue;
        const index = row * grid.cols + col;
        const contribution = score * Math.exp(-0.5 * (distance / sigma) ** 2);
        if (point.kind === 'venue') {
          venueSum[index] += contribution;
          venueMax[index] = Math.max(venueMax[index], contribution);
        } else grid.values[index] = Math.max(grid.values[index], contribution);
        // Between two cells the share is their average, weighted by how much
        // of each cell's crowd reaches this point.
        if (shareSum && shareWeight && isShare(point.stationaryShare)) {
          shareSum[index] += point.stationaryShare * contribution;
          shareWeight[index] += contribution;
        }
      }
    }
  }

  for (let index = 0; index < cellCount; index += 1) {
    if (venueSum[index] > 0) {
      const venueValue = Math.max(saturatedVenueSum(venueSum[index]), venueMax[index]);
      grid.values[index] = Math.max(grid.values[index], venueValue);
    }
    if (stationaryShare && shareSum && shareWeight && shareWeight[index] > 0) {
      stationaryShare[index] = shareSum[index] / shareWeight[index];
    }
  }

  if (stationaryShare) grid.stationaryShare = stationaryShare;
  return grid;
}

function isShare(value: number | null | undefined): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}
