import {
  mdiBankOutline, mdiBlur, mdiChevronLeft, mdiClose, mdiFormatListNumbered, mdiGlassCocktail, mdiMapMarker, mdiMapMarkerRadiusOutline,
  mdiMusicNote, mdiSilverwareForkKnife, mdiSubwayVariant, mdiTree, mdiTreeOutline,
} from '@mdi/js';
import type { FocusContour, FocusPeak } from '@app/features/map/focus-zones/focus-zones';

import { AttributionControl, Map as MapView, Marker } from '../vendor/maplibre-gl.mjs';
import { mapStyle, themePaint, type Theme } from './map-style';

type Activity = 'aperitivo' | 'food' | 'nightlife' | 'outdoor' | 'culture';
type Level = 'city' | 'district' | 'street';
type Hour = { score: number; still: number | null };
type Area = {
  lat: number; lng: number; name: string; label: string; color: string; score: number; still: number | null; kind: string;
  venue: string | null; hours: Hour[] | null;
};

const CATEGORIES: Record<Activity, { label: string; color: string; icon: string }> = {
  aperitivo: { label: 'Aperitivo', color: '#FF4668', icon: mdiGlassCocktail },
  food: { label: 'Food', color: '#FF8A3D', icon: mdiSilverwareForkKnife },
  nightlife: { label: 'Nightlife', color: '#7650D8', icon: mdiMusicNote },
  outdoor: { label: 'Outdoor', color: '#35A86B', icon: mdiTreeOutline },
  culture: { label: 'Culture', color: '#3D82D8', icon: mdiBankOutline },
};
const VENUES: { id: string; name: string; cat: Activity; lat: number; lng: number }[] = [
  { id: 'darsena', name: 'Darsena', cat: 'aperitivo', lat: 45.4523, lng: 9.1782 },
  { id: 'pavese', name: 'Alzaia Naviglio Pavese', cat: 'nightlife', lat: 45.447, lng: 9.1792 },
  { id: 'colonne', name: 'Colonne di San Lorenzo', cat: 'aperitivo', lat: 45.4583, lng: 9.1813 },
  { id: 'como', name: 'Corso Como', cat: 'nightlife', lat: 45.4818, lng: 9.1872 },
  { id: 'isola', name: 'Via Borsieri', cat: 'nightlife', lat: 45.488, lng: 9.1895 },
  { id: 'brera', name: 'Via Fiori Chiari', cat: 'aperitivo', lat: 45.4716, lng: 9.1868 },
  { id: 'sempione', name: 'Parco Sempione', cat: 'outdoor', lat: 45.4728, lng: 9.1755 },
  { id: 'arco', name: 'Arco della Pace', cat: 'aperitivo', lat: 45.4758, lng: 9.1722 },
  { id: 'duomo', name: 'Piazza del Duomo', cat: 'culture', lat: 45.4641, lng: 9.1919 },
  { id: 'castello', name: 'Castello Sforzesco', cat: 'culture', lat: 45.4705, lng: 9.1795 },
  { id: 'pinacoteca', name: 'Pinacoteca di Brera', cat: 'culture', lat: 45.472, lng: 9.188 },
  { id: 'venezia', name: 'Lazzaretto', cat: 'nightlife', lat: 45.4778, lng: 9.2058 },
  { id: 'montanelli', name: 'Giardini Montanelli', cat: 'outdoor', lat: 45.4728, lng: 9.2 },
  { id: 'aulenti', name: 'Piazza Gae Aulenti', cat: 'food', lat: 45.4838, lng: 9.1902 },
  { id: 'buenos', name: 'Corso Buenos Aires', cat: 'food', lat: 45.481, lng: 9.211 },
  { id: 'romana', name: 'Corso di Porta Romana', cat: 'food', lat: 45.4555, lng: 9.1985 },
  { id: 'citylife', name: 'CityLife', cat: 'food', lat: 45.4778, lng: 9.1555 },
  { id: 'studi', name: 'Piazza Leonardo da Vinci', cat: 'food', lat: 45.478, lng: 9.2272 },
  { id: 'ravizza', name: 'Parco Ravizza', cat: 'outdoor', lat: 45.447, lng: 9.196 },
  { id: 'tortona', name: 'Via Tortona', cat: 'nightlife', lat: 45.4525, lng: 9.166 },
];

/* Same values as the app. */
const LEVELS = [
  { threshold: 45, color: '#FFD84A', label: 'Busy' },
  { threshold: 65, color: '#FF7A2F', label: 'Very busy' },
  { threshold: 83, color: '#F1424E', label: 'Packed' },
];
/** The app's crowd engine names the gatherings in Italian; this page is in English. */
const ENGLISH: Record<string, string> = { Pranzo: 'Lunch', Cena: 'Dinner', Tramonto: 'Sunset', "All'aperto": 'Outdoor', Passeggio: 'Out for a stroll', Folla: 'Crowd' };
const KIND_LABELS: Record<string, string> = { gathering: 'People staying', mixed: 'Staying and passing', flow: 'Passing through' };
const AREA_VIEW = { pitch: 62, headingOffset: 25, zoom: 16.15, enterMs: 1600, exitMs: 1200 };
const TAG_MAX_LATITUDE_DELTA = 0.04;
const HOME = { center: [9.1872, 45.4668] as [number, number], latitudeDelta: 0.072 };
const QUIET = '#B4B2A9';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector(selector) as T;
const icon = (path: string, size: number) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;
const levelOf = (score: number) => [...LEVELS].reverse().find((level) => score >= level.threshold) ?? null;
const clock = (hour: number) => {
  const minutes = Math.round((((hour % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

/* ---------------------------------------------------------------------------
   State
--------------------------------------------------------------------------- */

const state = {
  mode: 'crowd' as 'crowd' | 'places',
  category: null as Activity | null,
  time: 'now' as 'now' | 'today' | 'week',
  /** Chosen hour; null follows the clock. */
  hour: null as number | null,
  weekday: romeNow().weekday,
  area: null as Area | null,
};

let peaks: FocusPeak[] = [];
let contours: FocusContour[] = [];
let venueScores: Record<string, number> = {};

function romeNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { hour: Number(value('hour')) + Number(value('minute')) / 60, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(value('weekday')) };
}

/** The simulated moment: today, or the next chosen weekday. */
function simulatedDate() {
  const days = state.time === 'week' ? (state.weekday - romeNow().weekday + 7) % 7 : 0;
  return Date.now() + days * 86_400_000;
}
const shownHour = () => state.hour ?? romeNow().hour;

/* ---------------------------------------------------------------------------
   Map
--------------------------------------------------------------------------- */

const container = $('#map');
const metersPerPixel = (zoom: number) => (40_075_016.7 * Math.cos((45.4642 * Math.PI) / 180)) / (512 * 2 ** zoom);
const latitudeDelta = () => (metersPerPixel(map.getZoom()) * container.clientHeight) / 111_320;
const homeZoom = () => Math.log2((40_075_016.7 * Math.cos((45.4642 * Math.PI) / 180)) / (512 * (((container.clientWidth > 700 ? 0.056 : HOME.latitudeDelta) * 111_320) / Math.max(600, container.clientHeight))));
/** The app's thresholds, with the closest level starting a little earlier. */
const detailLevel = (): Level => {
  const delta = latitudeDelta();
  return delta > 0.04 ? 'city' : delta > 0.017 ? 'district' : 'street';
};

const map = new MapView({
  container,
  style: mapStyle('muted'),
  center: HOME.center,
  zoom: homeZoom(),
  minZoom: 10.5,
  maxZoom: 18.5,
  maxPitch: 70,
  maxBounds: [[8.98, 45.36], [9.4, 45.58]],
  attributionControl: false,
  fadeDuration: 150,
  canvasContextAttributes: { antialias: true },
});
map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
map.touchZoomRotate.enableRotation();
map.on('error', (event) => {
  if (!navigator.onLine) $('#live-text').textContent = 'You are offline: the map cannot load';
  console.warn(event.error?.message ?? event);
});

/** The credits open by themselves, then fold into their "i" button. */
const foldCredits = () => {
  const credits = document.querySelector('.maplibregl-ctrl-attrib');
  credits?.classList.remove('maplibregl-compact-show');
  credits?.removeAttribute('open');
};
map.once('idle', () => setTimeout(foldCredits, 5000));

// The credits sit beside the 3D button, whatever is open below it.
new ResizeObserver(() => {
  const dock = $('#dock');
  const button = $('#tilt');
  document.body.style.setProperty('--dock', `${dock.clientHeight - button.offsetTop - button.offsetHeight}px`);
}).observe($('#dock'));

/** Small round signs for landmarks, parks and underground stations. */
function addSigns() {
  const signs: [id: string, color: string, path: string][] = [
    ['poi-landmark', '#B08D6A', mdiBankOutline], ['poi-park', '#5FAE63', mdiTree], ['poi-transit', '#5B8DD6', mdiSubwayVariant],
  ];
  for (const [id, color, path] of signs) {
    const size = 72;
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#FFFFFF';
    context.beginPath(); context.arc(36, 36, 34, 0, Math.PI * 2); context.fill();
    context.fillStyle = color;
    context.beginPath(); context.arc(36, 36, 30, 0, Math.PI * 2); context.fill();
    context.translate(16, 16); context.scale(40 / 24, 40 / 24);
    context.fillStyle = '#FFFFFF';
    context.fill(new Path2D(path));
    map.addImage(id, context.getImageData(0, 0, size, size), { pixelRatio: 2 });
  }
}

const BLANK: [[number, number], [number, number], [number, number], [number, number]] = [[9.1, 45.5], [9.2, 45.5], [9.2, 45.4], [9.1, 45.4]];
let heatFront = 0;

map.on('style.load', () => {
  addSigns();
  for (const id of ['heat-0', 'heat-1']) {
    map.addSource(id, { type: 'image', url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', coordinates: BLANK });
    map.addLayer({
      id, type: 'raster', source: id,
      paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-opacity-transition': { duration: 260, delay: 0 } },
    }, 'building-3d');
  }
  map.addSource('isolines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'isoline-hit', type: 'fill', source: 'isolines', paint: { 'fill-opacity': 0 } }, 'building-3d');
  // Under the buildings when the map is tilted, over them when it is flat.
  for (const [id, before] of [['isoline', 'building-3d'], ['isoline-flat', 'street-name']]) {
    map.addLayer({
      id, type: 'line', source: 'isolines',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 14, 1.4, 17, 2.4],
        'line-opacity': 0, 'line-opacity-transition': { duration: 300, delay: 0 },
      },
    }, before);
  }
  compute();
});

function applyTheme() {
  const theme: Theme = state.area ? 'night' : state.mode === 'crowd' ? 'muted' : 'standard';
  for (const [layer, paint] of Object.entries(themePaint(theme))) {
    for (const [property, value] of Object.entries(paint)) map.setPaintProperty(layer, property as never, value as never);
  }
  document.body.dataset.theme = theme;
}

/** The heat is visible in crowd mode and always in the 3D view, as in the app. */
const heatVisible = () => state.mode === 'crowd' || state.area !== null;

function applyHeatVisibility() {
  const on = heatVisible();
  map.setPaintProperty(`heat-${heatFront}`, 'raster-opacity', on ? (state.area ? 0.95 : 0.9) : 0);
  map.setPaintProperty(`heat-${1 - heatFront}`, 'raster-opacity', 0);
  map.setPaintProperty('isoline', 'line-opacity', on ? 0.95 : 0);
  map.setPaintProperty('isoline-flat', 'line-opacity', on && map.getPitch() < 8 ? 0.95 : 0);
}

/* ---------------------------------------------------------------------------
   Crowd engine (worker): only the latest request matters
--------------------------------------------------------------------------- */

const worker = new Worker('worker.js', { type: 'module' });
let sequence = 0;
let busy = false;
let queued = false;
const waiting = new Map<number, (data: any) => void>();

function ask<T>(message: Record<string, unknown>): Promise<T> {
  sequence += 1;
  const id = sequence;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage({ ...message, id });
  });
}
worker.onmessage = ({ data }) => {
  waiting.get(data.id)?.(data);
  waiting.delete(data.id);
};

let lastKey = '';
async function compute() {
  if (!map.getSource('isolines')) return;
  if (busy) { queued = true; return; }
  const level = detailLevel();
  const now = simulatedDate();
  // The simulation changes by itself every ten minutes: nothing to redo before.
  // Street level follows the view, in steps of about 500 m.
  const { lat, lng } = map.getCenter();
  const center = level === 'street' ? { lat: Math.round(lat / 0.005) * 0.005, lng: Math.round(lng / 0.007) * 0.007 } : { lat: HOME.center[1], lng: HOME.center[0] };
  const key = [level, center.lat, center.lng, state.category, state.hour ?? `now${Math.floor(now / 60_000)}`, Math.floor(now / 600_000)].join('|');
  if (key === lastKey) return;
  lastKey = key;
  busy = true;
  const result = await ask<any>({
    type: 'zones', now, hour: state.hour, level, center, activity: state.category,
    venues: VENUES.map(({ id, lat, lng }) => ({ id, lat, lng })),
  });
  peaks = result.peaks;
  contours = result.contours;
  venueScores = result.venues;
  drawHeat(result);
  updateArea();
  renderTags();
  renderMarkers();
  renderLive();
  document.body.dataset.ms = String(Math.round(result.ms));
  busy = false;
  if (queued) { queued = false; void compute(); }
}

function drawHeat({ heat, bounds }: any) {
  const back = 1 - heatFront;
  const image = new ImageData(new Uint8ClampedArray(heat.pixels.buffer), heat.width, heat.height);
  const { west, south, east, north } = bounds;
  (map.getSource(`heat-${back}`) as any).updateImage({ image, coordinates: [[west, north], [east, north], [east, south], [west, south]] });
  heatFront = back;
  const ring = (points: { latitude: number; longitude: number }[]) => {
    const line = points.map((point) => [point.longitude, point.latitude]);
    line.push(line[0]);
    return line;
  };
  (map.getSource('isolines') as any).setData({
    type: 'FeatureCollection',
    features: contours.map((contour) => ({
      type: 'Feature',
      properties: { id: contour.id, level: contour.levelIndex, color: contour.color },
      geometry: { type: 'Polygon', coordinates: [ring(contour.coordinates), ...contour.holes.map(ring)] },
    })),
  });
  applyHeatVisibility();
}

/* ---------------------------------------------------------------------------
   Focus tags and venue markers
--------------------------------------------------------------------------- */

const tags = new Map<string, { marker: Marker; element: HTMLElement; peak: FocusPeak }>();

function renderTags() {
  const wanted = new Map(
    (state.mode === 'crowd' && !state.area && latitudeDelta() <= TAG_MAX_LATITUDE_DELTA ? peaks.filter((peak) => peak.isPrimary) : [])
      .map((peak) => [`${peak.name}`, peak]),
  );
  for (const [key, tag] of tags) if (!wanted.has(key)) { tag.marker.remove(); tags.delete(key); }
  for (const [key, peak] of wanted) {
    let tag = tags.get(key);
    if (!tag) {
      const element = document.createElement('button');
      element.className = 'tag';
      element.innerHTML = '<i></i><span><b></b><em></em></span>';
      element.addEventListener('click', (event) => { event.stopPropagation(); enterPeak(tags.get(key)!.peak); });
      tag = { element, peak, marker: new Marker({ element, anchor: 'center' }).setLngLat([peak.longitude, peak.latitude]).addTo(map) };
      tags.set(key, tag);
    }
    tag.peak = peak;
    tag.marker.setLngLat([peak.longitude, peak.latitude]);
    tag.element.querySelector('i')!.style.background = peak.activity ? CATEGORIES[peak.activity].color : '#F1424E';
    // A street people only walk through is not a place to go to.
    tag.element.querySelector('b')!.textContent = peak.kind === 'flow' ? KIND_LABELS.flow : ENGLISH[peak.label] ?? peak.label;
    tag.element.querySelector('em')!.textContent = ` · ${peak.name}`;
  }
  declutterTags();
}

/** The busiest place keeps its tag when two of them would overlap. */
function declutterTags() {
  const kept: { x: number; y: number; width: number }[] = [];
  for (const { element, peak } of [...tags.values()].sort((a, b) => b.peak.score - a.peak.score)) {
    const { x, y } = map.project([peak.longitude, peak.latitude]);
    const width = element.offsetWidth || 120;
    const hidden = kept.some((other) => Math.abs(other.x - x) < (other.width + width) / 2 + 4 && Math.abs(other.y - y) < 30);
    element.classList.toggle('hidden', hidden);
    if (!hidden) kept.push({ x, y, width });
  }
}

const markers = new Map<string, { marker: Marker; element: HTMLElement }>();

function renderMarkers() {
  const shown = state.mode === 'places' && !state.area ? VENUES.filter((venue) => !state.category || venue.cat === state.category) : [];
  for (const [id, { marker }] of markers) if (!shown.some((venue) => venue.id === id)) { marker.remove(); markers.delete(id); }
  for (const venue of shown) {
    const score = venueScores[venue.id] ?? 0;
    let entry = markers.get(venue.id);
    if (!entry) {
      const element = document.createElement('button');
      element.className = 'venue';
      element.setAttribute('aria-label', venue.name);
      element.innerHTML = `<u></u><span>${icon(CATEGORIES[venue.cat].icon, 24)}</span>`;
      element.addEventListener('click', (event) => { event.stopPropagation(); enterVenue(venue.id); });
      entry = { element, marker: new Marker({ element, anchor: 'center' }).setLngLat([venue.lng, venue.lat]).addTo(map) };
      markers.set(venue.id, entry);
    }
    entry.element.style.setProperty('--size', `${27 + score * 0.29}px`);
    entry.element.style.setProperty('--category', CATEGORIES[venue.cat].color);
    entry.element.style.setProperty('--crowd', levelOf(score)?.color ?? QUIET);
    entry.element.style.zIndex = String(Math.round(score));
  }
}

/* ---------------------------------------------------------------------------
   3D area view
--------------------------------------------------------------------------- */

let cameraBefore: { center: any; zoom: number; bearing: number } | null = null;

function enterArea(area: Area) {
  const first = state.area === null;
  if (first) cameraBefore = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing() };
  state.area = area;
  document.body.classList.add('in-area');
  closeSheet();
  foldCredits();
  renderArea();
  renderTags();
  renderMarkers();
  applyTheme();
  applyHeatVisibility();
  map.flyTo({
    center: [area.lng, area.lat], zoom: AREA_VIEW.zoom, pitch: AREA_VIEW.pitch,
    bearing: (cameraBefore?.bearing ?? 0) + AREA_VIEW.headingOffset,
    duration: AREA_VIEW.enterMs, padding: { top: 40, right: 0, bottom: 210, left: 0 }, curve: 1.1,
  });
  void ask<{ hours: Hour[] }>({ type: 'curve', now: simulatedDate(), lat: area.lat, lng: area.lng }).then(({ hours }) => {
    if (state.area !== area) return;
    area.hours = hours;
    updateArea();
  });
}

const enterPeak = (peak: FocusPeak) => enterArea({
  lat: peak.latitude, lng: peak.longitude, name: peak.name, label: ENGLISH[peak.label] ?? peak.label, score: peak.score, still: peak.stationaryShare, kind: peak.kind,
  color: peak.activity ? CATEGORIES[peak.activity].color : '#F1424E', venue: null, hours: null,
});

function enterVenue(id: string) {
  const venue = VENUES.find((candidate) => candidate.id === id)!;
  const category = CATEGORIES[venue.cat];
  enterArea({ lat: venue.lat, lng: venue.lng, name: venue.name, label: category.label, color: category.color, score: venueScores[id] ?? 0, still: null, kind: 'unknown', venue: id, hours: null });
}

function exitArea() {
  if (!state.area) return;
  state.area = null;
  document.body.classList.remove('in-area');
  applyTheme();
  applyHeatVisibility();
  if (cameraBefore) map.easeTo({ ...cameraBefore, pitch: 0, duration: AREA_VIEW.exitMs, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
  cameraBefore = null;
}

/** Keeps the open card in step with the chosen hour. */
function updateArea() {
  const area = state.area;
  if (!area) return;
  const metersX = 111_320 * Math.cos((area.lat * Math.PI) / 180);
  const near = peaks
    .map((peak) => ({ peak, distance: Math.hypot((peak.latitude - area.lat) * 111_320, (peak.longitude - area.lng) * metersX) }))
    .filter(({ peak, distance }) => distance < 160 || (!area.venue && peak.name === area.name))
    .sort((a, b) => b.peak.score - a.peak.score)[0]?.peak;
  const hour = area.hours?.[Math.floor(shownHour()) % 24];
  if (near) {
    area.score = near.score; area.still = near.stationaryShare; area.kind = near.kind;
    if (!area.venue) { area.label = near.label; area.color = near.activity ? CATEGORIES[near.activity].color : '#F1424E'; }
  } else if (hour) {
    area.score = Math.min(hour.score, LEVELS[0].threshold - 1); area.still = null; area.kind = 'unknown';
  }
  renderArea();
}

function renderArea() {
  const area = state.area;
  if (!area) return;
  const level = levelOf(area.score);
  const kind = KIND_LABELS[area.kind];
  const now = Math.floor(shownHour()) % 24;
  $('#area-dot').style.background = area.color;
  $('#area-label').style.color = area.color;
  $('#area-label').textContent = area.label;
  $('#area-name').textContent = area.name;
  $('#area-levels').innerHTML = LEVELS.map((step) => `<i style="background:${area.score >= step.threshold ? step.color : 'rgba(255,255,255,.14)'}"></i>`).join('');
  $('#area-level').textContent = level?.label ?? 'Quiet';
  $('#area-kind').textContent = kind && area.still !== null ? `${kind} · about ${Math.round(area.still * 100)}% staying` : ' ';
  $('#area-hour').textContent = state.hour === null ? `Now, ${clock(shownHour())}` : `At ${clock(shownHour())}`;
  $('#area-chart').innerHTML = (area.hours ?? Array.from({ length: 24 }, () => ({ score: 0, still: null })))
    .map((hour, index) => `<i class="${index === now ? 'on' : ''}" style="--h:${Math.max(5, hour.score)}%;--c:${levelOf(hour.score)?.color ?? 'rgba(255,255,255,.3)'}"></i>`).join('');
}

/* ---------------------------------------------------------------------------
   Map gestures
--------------------------------------------------------------------------- */

map.on('click', (event) => {
  if (!heatVisible()) return;
  const hits = map.queryRenderedFeatures(event.point, { layers: ['isoline-hit'] });
  const inner = hits.sort((a, b) => b.properties.level - a.properties.level)[0];
  const contour = inner && contours.find((candidate) => candidate.id === inner.properties.id);
  if (!contour) return;
  // As in the app: the strongest named gathering inside this isoline.
  const inside = peaks.filter((peak) => contour.peakIds.includes(peak.id));
  const target = inside.find((peak) => peak.isPrimary) ?? peaks.find((peak) => peak.isPrimary && peak.name === inside[0]?.name) ?? inside[0];
  if (target) enterPeak(target);
});

map.on('moveend', () => { void compute(); renderTags(); renderTilt(); });
map.on('zoom', () => { if (tags.size) declutterTags(); });
map.on('pitch', renderTilt);
map.on('rotate', renderTilt);

let wasFlat = true;
map.on('pitch', () => {
  const flat = map.getPitch() < 8;
  if (flat === wasFlat || !map.getLayer('isoline-flat')) return;
  wasFlat = flat;
  map.setPaintProperty('isoline-flat', 'line-opacity', flat && heatVisible() ? 0.95 : 0);
});

const tilted = () => map.getPitch() > 5 || Math.abs(map.getBearing()) > 5;
function renderTilt() {
  $('#tilt').textContent = tilted() ? '2D' : '3D';
}
$('#tilt').addEventListener('click', () => {
  if (tilted()) map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
  else map.easeTo({ pitch: 58, bearing: -18, zoom: Math.max(map.getZoom(), 15), duration: 1100 });
});

/* ---------------------------------------------------------------------------
   Chrome
--------------------------------------------------------------------------- */

const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']] as const;

function renderLive() {
  const count = peaks.filter((peak) => peak.isPrimary).length;
  const text = state.mode === 'places'
    ? `Simulation · ${state.category ? VENUES.filter((venue) => venue.cat === state.category).length : VENUES.length} places`
    : count === 0 ? 'Simulation · no busy zones' : `Simulation · ${count} ${count === 1 ? 'zone' : 'zones'}`;
  $('#live-text').textContent = text;
}

function renderChrome() {
  $('#mode-crowd').classList.toggle('on', state.mode === 'crowd');
  $('#mode-places').classList.toggle('on', state.mode === 'places');
  document.querySelectorAll<HTMLElement>('[data-time]').forEach((chip) => chip.classList.toggle('on', chip.dataset.time === state.time));
  document.querySelectorAll<HTMLElement>('[data-category]').forEach((chip) => {
    const on = (chip.dataset.category || null) === state.category;
    chip.classList.toggle('on', on);
    const category = CATEGORIES[chip.dataset.category as Activity];
    chip.style.background = on ? category?.color ?? '#111111' : '';
    chip.style.borderColor = on ? category?.color ?? '#111111' : '';
  });
  $('#days').hidden = state.time !== 'week';
  document.querySelectorAll<HTMLElement>('[data-day]').forEach((day) => day.classList.toggle('on', Number(day.dataset.day) === state.weekday));
  const hour = shownHour();
  $<HTMLInputElement>('#hour').value = String(hour);
  $('#hour').style.setProperty('--p', `${(hour / 23.75) * 100}%`);
  $('#hour-text').textContent = clock(hour);
  $('#hour-note').textContent = state.time === 'now' ? 'Now' : state.time === 'today' ? 'Today' : WEEKDAYS.find(([day]) => day === state.weekday)![1];
}

function update() {
  renderChrome();
  if (state.area) updateArea();
  void compute();
}

$('#times').innerHTML = [['now', 'Now'], ['today', 'Today'], ['week', 'Week']].map(([id, label]) => `<button class="chip time" data-time="${id}">${label}</button>`).join('');
$('#categories').innerHTML = '<button class="chip" data-category="">All</button>'
  + Object.entries(CATEGORIES).map(([id, category]) => `<button class="chip" data-category="${id}">${icon(category.icon, 17)}${category.label}</button>`).join('');
$('#days').innerHTML = WEEKDAYS.map(([day, label]) => `<button data-day="${day}">${label}</button>`).join('');
$('#pin').innerHTML = icon(mdiMapMarker, 19);
$('#mode-crowd').innerHTML = icon(mdiBlur, 22);
$('#mode-places').innerHTML = icon(mdiMapMarkerRadiusOutline, 22);
$('#ranking').innerHTML = icon(mdiFormatListNumbered, 22);
$('#back').innerHTML = `${icon(mdiChevronLeft, 22)}<span>Map</span>`;
document.querySelectorAll('[data-close]').forEach((button) => { button.innerHTML = icon(mdiClose, 18); });

$('#city').addEventListener('click', () => map.flyTo({ center: HOME.center, zoom: homeZoom(), pitch: 0, bearing: 0, duration: 1200 }));
for (const mode of ['crowd', 'places'] as const) {
  $(`#mode-${mode}`).addEventListener('click', () => {
    state.mode = mode;
    applyTheme();
    applyHeatVisibility();
    renderChrome(); renderTags(); renderMarkers(); renderLive();
  });
}
$('#times').addEventListener('click', (event) => {
  const chip = (event.target as Element).closest<HTMLElement>('[data-time]');
  if (!chip) return;
  state.time = chip.dataset.time as typeof state.time;
  state.hour = state.time === 'now' ? null : state.hour ?? Math.round(romeNow().hour * 4) / 4;
  if (state.time !== 'week') state.weekday = romeNow().weekday;
  update();
});
$('#categories').addEventListener('click', (event) => {
  const chip = (event.target as Element).closest<HTMLElement>('[data-category]');
  if (!chip) return;
  state.category = (chip.dataset.category || null) as Activity | null;
  chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  renderMarkers(); renderLive(); update();
});
$('#days').addEventListener('click', (event) => {
  const day = (event.target as Element).closest<HTMLElement>('[data-day]');
  if (!day) return;
  state.weekday = Number(day.dataset.day);
  update();
});

function chooseHour(hour: number) {
  state.hour = hour;
  if (state.time === 'now') state.time = 'today';
  update();
}
$('#hour').addEventListener('input', () => chooseHour(Number($<HTMLInputElement>('#hour').value)));

// The chart in the 3D card is also a time scrubber.
const chart = $('#area-chart');
const scrub = (event: PointerEvent) => {
  const box = chart.getBoundingClientRect();
  const hour = Math.max(0, Math.min(23, Math.floor(((event.clientX - box.left) / box.width) * 24)));
  if (hour !== state.hour) chooseHour(hour);
};
chart.addEventListener('pointerdown', (event) => { chart.setPointerCapture(event.pointerId); scrub(event); });
chart.addEventListener('pointermove', (event) => { if (chart.hasPointerCapture(event.pointerId)) scrub(event); });

$('#back').addEventListener('click', exitArea);
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if ($('#sheet').classList.contains('show')) closeSheet(); else exitArea();
});

/* Ranking */
const sheet = $('#sheet');
function closeSheet() { sheet.classList.remove('show'); $('#scrim').classList.remove('show'); }
$('#ranking').addEventListener('click', async () => {
  const { peaks: top } = await ask<{ peaks: FocusPeak[] }>({ type: 'rank', now: simulatedDate(), hour: state.hour });
  $('#sheet-hour').textContent = state.time === 'now' ? `now, ${clock(shownHour())}` : `at ${clock(shownHour())}`;
  $('#sheet-list').replaceChildren(...top.map((peak, index) => {
    const row = document.createElement('button');
    row.className = 'row';
    row.innerHTML = `<b>${index + 1}</b><span><strong></strong><small></small></span><i style="--w:${peak.score}%;--c:${levelOf(peak.score)?.color ?? QUIET}"></i>`;
    row.querySelector('strong')!.textContent = peak.name;
    row.querySelector('small')!.textContent = `${peak.kind === 'flow' ? KIND_LABELS.flow : ENGLISH[peak.label] ?? peak.label} · ${levelOf(peak.score)?.label ?? 'Quiet'}`;
    row.addEventListener('click', () => enterPeak(peak));
    return row;
  }));
  if (top.length === 0) $('#sheet-list').innerHTML = '<p>The city is quiet at this hour. Try another time.</p>';
  sheet.classList.add('show'); $('#scrim').classList.add('show');
});
$('#sheet-close').addEventListener('click', closeSheet);
$('#scrim').addEventListener('click', closeSheet);

/* Install hint, on touch devices only */
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const remember = (value?: string) => {
  try { if (value) localStorage.setItem('lc-install-dismissed', value); return localStorage.getItem('lc-install-dismissed'); } catch { return null; }
};
$('#install').hidden = standalone || !matchMedia('(pointer: coarse)').matches || remember() === '1';
$('#install-close').addEventListener('click', () => { $('#install').hidden = true; remember('1'); });

setInterval(() => { if (state.time === 'now' && !document.hidden) update(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
renderChrome();
(window as any).liveCity = { map, state };
