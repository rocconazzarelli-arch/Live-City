/**
 * A map style that follows Apple Maps: warm paper land, white streets, soft
 * greens, pale blue water, and 3D buildings. `muted` is used under the
 * heatmap (Apple's "muted standard"), `standard` under the place markers and
 * `night` in the 3D area view, as in the app.
 */
import type { StyleSpecification } from '../vendor/maplibre-gl.mjs';

export type Theme = 'muted' | 'standard' | 'night';

const PALETTE = {
  muted: {
    land: '#F5F3EF', residential: '#F2F0EB', institution: '#EFEBE4', park: '#E0EBD6', wood: '#D4E4C9', water: '#BCDCEB',
    street: '#FFFFFF', streetEdge: '#E6E2DA', major: '#FFFFFF', majorEdge: '#DDD8CE', motorway: '#FBF3E0', motorwayEdge: '#E6DABF',
    path: '#E8E3D9', rail: '#DDD9D1', building: '#EAE6DE', buildingFlat: '#EBE8E1',
    place: '#6E6B66', placeSoft: '#97938C', streetText: '#99958D', waterText: '#6FA3BC', halo: '#FBFAF7', poi: '#8A867F',
  },
  standard: {
    land: '#F9F5ED', residential: '#F6F1E8', institution: '#F2ECE1', park: '#CBE8B8', wood: '#BDE0AB', water: '#9DD6EF',
    street: '#FFFFFF', streetEdge: '#E4DDCF', major: '#FFFFFF', majorEdge: '#D8CFBE', motorway: '#FFE09A', motorwayEdge: '#EDC26B',
    path: '#E9E0D0', rail: '#D8D1C4', building: '#EEE6D8', buildingFlat: '#EFE8DB',
    place: '#57534D', placeSoft: '#86817A', streetText: '#857F76', waterText: '#4E94B5', halo: '#FFFDF8', poi: '#6F6A62',
  },
  night: {
    land: '#1B1E23', residential: '#191C21', institution: '#1E2127', park: '#1B2C24', wood: '#193024', water: '#12283B',
    street: '#333940', streetEdge: '#23272D', major: '#434A53', majorEdge: '#262B31', motorway: '#5A4F3B', motorwayEdge: '#332D22',
    path: '#2A2F35', rail: '#2B3036', building: '#39404A', buildingFlat: '#262B32',
    place: '#D4D8DE', placeSoft: '#9AA1AB', streetText: '#8E959F', waterText: '#5F8FAE', halo: '#14171B', poi: '#A9B0BA',
  },
} satisfies Record<Theme, Record<string, string>>;

type Colors = (typeof PALETTE)['muted'];

/** Every themed colour, by layer: also used to fade from one theme to another. */
export function themePaint(theme: Theme): Record<string, Record<string, unknown>> {
  const c: Colors = PALETTE[theme];
  const label = (color: string) => ({ 'text-color': color, 'text-halo-color': c.halo });
  return {
    land: { 'background-color': c.land },
    residential: { 'fill-color': c.residential },
    institution: { 'fill-color': c.institution },
    wood: { 'fill-color': c.wood },
    park: { 'fill-color': c.park },
    grass: { 'fill-color': c.park },
    water: { 'fill-color': c.water },
    waterway: { 'line-color': c.water },
    'building-flat': { 'fill-color': c.buildingFlat },
    path: { 'line-color': c.path },
    rail: { 'line-color': c.rail },
    'street-edge': { 'line-color': c.streetEdge },
    'major-edge': { 'line-color': c.majorEdge },
    'motorway-edge': { 'line-color': c.motorwayEdge },
    street: { 'line-color': c.street },
    major: { 'line-color': c.major },
    motorway: { 'line-color': c.motorway },
    'building-3d': { 'fill-extrusion-color': c.building, 'fill-extrusion-opacity': theme === 'night' ? 0.72 : 0.62 },
    'street-name': label(c.streetText),
    'water-name': label(c.waterText),
    poi: label(c.poi),
    quarter: label(c.placeSoft),
    city: label(c.place),
  };
}

const zoom = (...stops: number[]) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const roads = (...classes: string[]) => ['all', ['match', ['get', 'class'], classes, true, false], ['!=', ['get', 'brunnel'], 'tunnel']];
// No glyph server: labels are drawn with the device's own font (San Francisco on Apple devices).
// The first, missing, family only tells the engine which weight to use.
const REGULAR = ['Map Medium', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'];
const BOLD = ['Map Semibold', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'];

export function mapStyle(theme: Theme): StyleSpecification {
  const paint = themePaint(theme);
  const source = 'omt';
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  const name = ['coalesce', ['get', 'name:en'], ['get', 'name']];
  const road = (id: string, filter: unknown, minzoom: number, width: unknown) =>
    ({ id, type: 'line', source, 'source-layer': 'transportation', minzoom, filter, layout: round, paint: { ...paint[id], 'line-width': width } });
  const fill = (id: string, sourceLayer: string, filter?: unknown, extra: Record<string, unknown> = {}) =>
    ({ id, type: 'fill', source, 'source-layer': sourceLayer, ...(filter ? { filter } : {}), paint: { ...paint[id], 'fill-antialias': false }, ...extra });

  const STREET = ['minor', 'service', 'tertiary'];
  const MAJOR = ['secondary', 'primary', 'trunk'];

  const layers = [
    { id: 'land', type: 'background', paint: paint.land },
    fill('residential', 'landuse', ['==', ['get', 'class'], 'residential']),
    fill('institution', 'landuse', ['match', ['get', 'class'], ['hospital', 'school', 'university', 'college', 'railway', 'military', 'stadium'], true, false]),
    fill('grass', 'landcover', ['==', ['get', 'class'], 'grass']),
    fill('park', 'park'),
    fill('wood', 'landcover', ['==', ['get', 'class'], 'wood']),
    fill('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel']),
    {
      id: 'waterway', type: 'line', source, 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      layout: round, paint: { ...paint.waterway, 'line-width': zoom(11, 1, 14, 4, 16, 12, 18, 34) },
    },
    fill('building-flat', 'building', undefined, { minzoom: 13, maxzoom: 14.5 }),
    road('path', ['match', ['get', 'class'], ['path', 'pedestrian', 'track'], true, false], 14.5, zoom(14, 0.8, 16, 2, 18, 5)),
    road('rail', ['match', ['get', 'class'], ['rail'], true, false], 12, zoom(12, 0.6, 16, 1.6, 18, 3)),
    road('street-edge', roads(...STREET), 13, zoom(13, 1.6, 14, 3, 16, 11, 18, 34)),
    road('major-edge', roads(...MAJOR), 10, zoom(10, 1, 12, 3, 14, 7.4, 16, 18, 18, 46)),
    road('motorway-edge', roads('motorway'), 8, zoom(8, 1.4, 12, 5, 14, 9, 16, 20, 18, 46)),
    road('street', roads(...STREET), 12, zoom(12, 0.5, 13, 1.1, 14, 2.2, 16, 9.4, 18, 31)),
    road('major', roads(...MAJOR), 10, zoom(10, 0.6, 12, 2, 14, 6, 16, 16, 18, 43)),
    road('motorway', roads('motorway'), 8, zoom(8, 0.8, 12, 3.4, 14, 7, 16, 17, 18, 42)),
    // The heat images and the isolines are inserted here, on the ground.
    {
      id: 'building-3d', type: 'fill-extrusion', source, 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        ...paint['building-3d'],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_height'], 8]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_min_height'], 0]],
        'fill-extrusion-vertical-gradient': true,
      },
    },
    {
      id: 'street-name', type: 'symbol', source, 'source-layer': 'transportation_name', minzoom: 14,
      filter: ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'minor', 'trunk', 'path', 'pedestrian'], true, false],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': name, 'text-font': REGULAR, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 9.5, 17, 12.5], 'text-padding': 8 },
      paint: { ...paint['street-name'], 'text-halo-width': 1.4 },
    },
    {
      id: 'water-name', type: 'symbol', source, 'source-layer': 'waterway', minzoom: 13, filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': ['Map Medium Italic', ...REGULAR.slice(1)], 'text-size': 11 },
      paint: { ...paint['water-name'], 'text-halo-width': 1 },
    },
    {
      id: 'poi', type: 'symbol', source, 'source-layer': 'poi', minzoom: 13.6,
      filter: ['any',
        ['match', ['get', 'subclass'], ['castle', 'station', 'subway'], true, false],
        ['all', ['match', ['get', 'class'], ['museum', 'park', 'attraction', 'monument'], true, false], ['<=', ['get', 'rank'], ['step', ['zoom'], 1, 15, 2, 16, 4, 17, 30]]],
      ],
      layout: {
        'icon-image': ['match', ['get', 'class'], 'railway', 'poi-transit', 'park', 'poi-park', 'poi-landmark'],
        'icon-size': 0.5, 'text-field': name, 'text-font': REGULAR, 'text-size': 10.5, 'text-anchor': 'top', 'text-offset': [0, 0.85],
        'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['get', 'rank'],
      },
      paint: { ...paint.poi, 'text-halo-width': 1.2 },
    },
    {
      id: 'quarter', type: 'symbol', source, 'source-layer': 'place', minzoom: 11.5, maxzoom: 16,
      filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood'], true, false],
      layout: { 'text-field': name, 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 10, 15, 13], 'text-max-width': 7, 'text-padding': 14, 'symbol-sort-key': ['get', 'rank'] },
      paint: { ...paint.quarter, 'text-halo-width': 1.4 },
    },
    {
      id: 'city', type: 'symbol', source, 'source-layer': 'place', maxzoom: 12.6,
      filter: ['match', ['get', 'class'], ['city', 'town'], true, false],
      layout: { 'text-field': name, 'text-font': BOLD, 'text-size': ['match', ['get', 'class'], 'city', 19, 12], 'symbol-sort-key': ['get', 'rank'] },
      paint: { ...paint.city, 'text-halo-width': 1.6 },
    },
  ];

  return {
    version: 8,
    sources: { [source]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    light: { anchor: 'viewport', position: [1.3, 215, 40], color: '#FFFFFF', intensity: 0.32 },
    transition: { duration: 900, delay: 0 },
    layers,
  } as unknown as StyleSpecification;
}
