// ---------------------------------------------------------------------------
// Palm Hills One: everything project-specific lives here.
// Sources (project folder X:\Projects\Vancore\A00100-Palm Hills One):
//   location   0_Project Data\1-Google Map Location\Google Maps Location.txt (received 2026-12-15)
//   landmarks  0_Project Data\3-Surroundings List\26_12_15\Landmarks within 10km - Palm Hills One.csv
//   unit specs 5-Units Data\PDFs\26_12_14\PH_One_Brochure_*.pdf (spec page of each brochure)
//   plots      js/plots.js (573 plots from the masterplan CAD, not confirmed by the client)
//   palette    0_Project Data\2-Project Identity\26_12_14\00_CI_Guide.pdf
// Availability and prices are SAMPLE values until the sales inventory arrives (see generateUnits).
// ---------------------------------------------------------------------------
import { PLOTS } from './plots.js';

export const CONFIG = {
  name: 'Palm Hills One',
  district: 'West Cairo',
  currency: 'EGP',

  location: { lat: 30.020588, lng: 31.039871, label: 'Palm Hills One, West Cairo' },
  mapMaxAltitude: 30000,      // highest the satellite map can go above the site (m)
  siteZoom: 15.4,             // satellite zoom that frames the site before the masterplan takes over
  northRotation: 37.8,        // the renders and plot map have north turned ~38° clockwise (from the CAD fit)
  pinMark: '1',

  // Aerial views. Each film plays from the view before it to this one; loops keep a view alive.
  // Plot positions on each still are in spots.js (block-matched to the top view). lift raises the marker
  // from the plot's ground centre towards the roof, as a share of the image height.
  views: [
    { id: 'top',   name: 'Top view',     still: 'assets/views/start.jpg', lift: 0.004 },
    { id: 'bird1', name: 'Aerial view 1', still: 'assets/views/bird1.jpg', film: 'assets/video/topdown-to-bird1.mp4', loop: 'assets/video/bird1-loop.mp4', lift: 0.006 },
    { id: 'bird2', name: 'Aerial view 2', still: 'assets/views/bird2.jpg', film: 'assets/video/bird1-to-bird2.mp4', loop: 'assets/video/bird2-loop.mp4', lift: 0.017 },
    { id: 'bird3', name: 'Aerial view 3', still: 'assets/views/bird3.jpg', film: 'assets/video/bird2-to-bird3.mp4', lift: 0.006 },
  ],
  mainView: 1,   // Aerial view 1 is the masterplan's home camera
  // Residences cameras: the four views above plus the numbered plot plan.
  plan: { id: 'plan', name: 'Plot plan', still: 'assets/plots/plotmap.jpg' },

  // Unit types. Spec rows are as printed on each brochure's spec page ("AVG." values).
  // beds = bedrooms incl. guest/basement master; staff rooms listed separately; baths incl. powder & guest WC.
  types: {
    'ss-a':  { name: 'Single Storey Villa A', short: 'SS Villa A', color: '#f2c94c', beds: 7, staff: 2, baths: 12, rate: 72000,
               spec: [['Land area', 1500], ['Total BUA', 673], ['Basement', 584], ['Uncovered basement', 96]], floors: ['basement', 'ground'] },
    'ss-b':  { name: 'Single Storey Villa B', short: 'SS Villa B', color: '#ef8b3a', beds: 6, staff: 2, baths: 10, rate: 72000,
               spec: [['Land area', 900], ['Total BUA', 403], ['Basement', 397], ['Uncovered basement', 79]], floors: ['basement', 'ground'] },
    'ss-c':  { name: 'Single Storey Villa C', short: 'SS Villa C', color: '#d8432f', beds: 5, staff: 2, baths: 11, rate: 72000,
               spec: [['Land area', 703], ['Total BUA', 308], ['Basement', 303], ['Uncovered basement', 73]], floors: ['basement', 'ground'] },
    'ss-d':  { name: 'Single Storey Villa D', short: 'SS Villa D', color: '#f19a90', beds: 4, staff: 2, baths: 8, rate: 72000,
               spec: [['Land area', 451], ['Total BUA', 195], ['Basement', 184], ['Uncovered basement', 58]], floors: ['basement', 'ground'] },
    'v1':    { name: 'Villa Type 01', short: 'Villa 1', color: '#6fb7ef', beds: 6, staff: 2, baths: 13, rate: 70000,
               spec: [['Land area', 1100], ['Total BUA', 746], ['Basement', 378], ['Uncovered basement', 111]], floors: ['basement', 'ground', 'first'] },
    'v2':    { name: 'Villa Type 02', short: 'Villa 2', color: '#3d6fd0', beds: 5, staff: 2, baths: 11, rate: 70000,
               spec: [['Land area', 700], ['Total BUA', 518], ['Basement', 269], ['Uncovered basement', 78]], floors: ['basement', 'ground', 'first'] },
    'v3':    { name: 'Villa Type 03', short: 'Villa 3', color: '#22b3a6', beds: 4, staff: 2, baths: 10, rate: 70000,
               spec: [['Land area', 500], ['Total BUA', 385], ['Basement', 159], ['Uncovered basement', 43]], floors: ['basement', 'ground', 'first'] },
    'twin':  { name: 'Twin House', short: 'Twin House', color: '#b13a86', beds: 3, staff: 2, baths: 8, rate: 64000,
               spec: [['Land area', 430], ['Total BUA', 340], ['Basement', 157], ['Uncovered basement', 28]], floors: ['basement', 'ground', 'first'] },
    'twin2': { name: 'Twin House 02', short: 'Twin House 2', color: '#f19fd0', beds: 3, staff: 2, baths: 7, rate: 64000,
               spec: [['Land area', 370], ['Total BUA', 358], ['Penthouse', 40], ['Roof', 114]], floors: ['ground', 'first', 'roof'] },
    'town':  { name: 'Town House', short: 'Town House', color: '#7d5ce0', beds: 3, staff: 2, baths: 7, rate: 60000,
               spec: [['Land area', 350], ['Total BUA', 358], ['Penthouse', 40], ['Roof', 114]], floors: ['ground', 'first', 'roof'] },
    'sd':    { name: 'Special Design', short: 'Special Design', color: '#e9eef5', spec: [], floors: [], onRequest: true },
  },
  floorNames: { basement: 'Basement', ground: 'Ground floor', first: 'First floor', roof: 'Penthouse & roof' },

  // Landmarks within 10 km (team list from OSM; coordinates approximate, verify before launch).
  landmarks: [
    { name: 'Hyper One', cat: 'shopping', lat: 30.03025, lng: 31.02116, text: 'Hypermarket and retail park on the 26th of July corridor.' },
    { name: 'Arkan Plaza Mall', cat: 'shopping', lat: 30.01998, lng: 31.00504, text: 'Open-air mall with restaurants, cafés and offices in Sheikh Zayed.' },
    { name: 'Mall of Egypt', cat: 'shopping', lat: 29.97210, lng: 31.01773, text: 'Large regional mall with cinema, family entertainment and Ski Egypt.' },
    { name: 'Mall of Arabia', cat: 'shopping', lat: 30.00677, lng: 30.97456, text: 'One of West Cairo’s largest shopping destinations, in 6th of October.' },
    { name: 'Smart Village', cat: 'business', lat: 30.07194, lng: 31.01853, text: 'Business park and technology hub on the Cairo–Alexandria Desert Road.' },
    { name: 'Sheikh Zayed Specialized Hospital', cat: 'health', lat: 30.03214, lng: 31.00341, text: 'Specialised public hospital serving Sheikh Zayed City.' },
    { name: 'Dar Al Fouad Hospital', cat: 'health', lat: 29.99749, lng: 30.96763, text: 'Private hospital known for cardiac and specialist care.' },
    { name: 'Nile University', cat: 'education', lat: 30.01236, lng: 30.98608, text: 'Private research university in Sheikh Zayed.' },
    { name: 'TPL Golf Club', cat: 'leisure', lat: 30.00527, lng: 31.05859, text: 'Golf course and club a short drive south-east of the site.' },
    { name: 'Dream Park', cat: 'leisure', lat: 29.96708, lng: 31.05965, text: 'Theme park and family entertainment on the Wahat Road.' },
    { name: 'Grand Egyptian Museum', cat: 'landmark', lat: 29.99457, lng: 31.11924, text: 'The world’s largest archaeological museum, beside the Giza plateau.' },
    { name: 'Giza Pyramids', cat: 'landmark', lat: 29.97599, lng: 31.13074, text: 'The Pyramids of Giza, about 20 minutes away by car.' },
  ],
  categories: { shopping: 'Shopping', business: 'Business', health: 'Hospitals', education: 'Education', leisure: 'Leisure & golf', landmark: 'Landmarks' },

  // Gallery: exterior renders, the villa renders and the films.
  renders: [
    ['cam01-bird-eye', 'The masterplan from above'], ['cam02-hill-view', 'View from The Hill'], ['cam02-hill-view-night', 'The Hill at night'],
    ['cam03-villas-street', 'Villa streets'], ['cam05-street', 'Arrival'], ['cam05-backyard', 'Private gardens'],
    ['cam07-street-car', 'Coming home'], ['cam08-bird-night', 'Evening over the community'], ['cam08-front', 'Villa frontage'],
    ['cam08-close', 'Villa entrance'], ['cam09-steps', 'Garden steps'], ['cam10-street-to-building', 'Landscaped streets'],
    ['cam11-backyard', 'Pool terrace'], ['cam12-backyard', 'Garden living'], ['cam12-backyard-to-villas', 'Gardens to the villas'],
    ['cam13-sun-rise', 'Dawn at The Hill'], ['cam-up', 'Palms and sky'],
  ],
  films: [
    ['30s', 'Palm Hills One', 30], ['location_20s', 'The location', 20], ['homes_25s', 'The homes', 25],
    ['family_25s', 'Family life', 25], ['evening_20s', 'Evenings', 20], ['15s', 'In 15 seconds', 15],
  ],
};

// Seeded random so the sample availability is stable between visits.
export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One record per plot. Replace status / price with the sales inventory (same fields) when it arrives.
export function generateUnits(cfg) {
  const r = rng(11);
  return PLOTS.map(([id, typeKey, x, y, mapType]) => {
    const t = cfg.types[typeKey];
    const v = r();
    const status = v < 0.3 ? 'sold' : v < 0.45 ? 'reserved' : 'available';
    const bua = t.spec.find(s => s[0] === 'Total BUA')?.[1];
    const price = t.onRequest ? null : Math.round(bua * t.rate * (0.96 + r() * 0.1) / 100000) * 100000;
    return { id, typeKey, type: t.name, x, y, mapType: mapType || null, status, price,
      land: t.spec.find(s => s[0] === 'Land area')?.[1] ?? null, bua: bua ?? null, beds: t.beds ?? null };
  });
}

export function money(v, cfg) {
  if (v == null) return 'On request';
  if (v >= 1e6) return `${cfg.currency} ${(v / 1e6).toFixed(1)}M`;
  return `${cfg.currency} ${Math.round(v / 1000)}K`;
}
