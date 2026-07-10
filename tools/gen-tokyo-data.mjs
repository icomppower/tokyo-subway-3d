// Build geography.points / geography.lines / schedule for the terrain-fork engine's data.js
// from OSM data (tools/fetch-osm-routes.mjs + tools/fetch-osm-stations.mjs):
//   - route relations  -> real track geometry, branches picked by greedy coverage
//   - station nodes    -> stations, assigned to lines by distance to their polylines
//   - schedule         -> headway-reconstructed weekday trips (ODPT's GTFS/timetables need
//     an access token): official-style peak/off-peak headways over the real station
//     sequences, hop times derived from real distances.
import fs from 'fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => resolve(root, ...a);

// weekday service bands: 06:00 peak-shoulder, 07-09 peak, 09-17 midday, 17-19:30 peak, 19:30-24 evening
const BANDS = (peak, off) => [
  [6 * 3600, 7 * 3600, off], [7 * 3600, 9 * 3600, peak], [9 * 3600, 17 * 3600, off],
  [17 * 3600, 19.5 * 3600, peak], [19.5 * 3600, 24 * 3600, off],
];
const LINES = [
  { id: 'g', en: 'Ginza', zh: '銀座線', color: '#FF9500', match: /東京メトロ銀座線/, headway: { peak: 150, off: 300 } },
  { id: 'm', en: 'Marunouchi', zh: '丸之內線', color: '#F62E36', match: /東京メトロ丸ノ内線/, headway: { peak: 160, off: 300 } },
  { id: 'h', en: 'Hibiya', zh: '日比谷線', color: '#B5B5AC', match: /東京メトロ日比谷線/, headway: { peak: 180, off: 300 } },
  { id: 't', en: 'Tozai', zh: '東西線', color: '#009BBF', match: /東京メトロ東西線/, headway: { peak: 150, off: 300 } },
  { id: 'c', en: 'Chiyoda', zh: '千代田線', color: '#00BB85', match: /^(東京メトロ)?千代田線/, headway: { peak: 180, off: 300 } },
  { id: 'y', en: 'Yurakucho', zh: '有樂町線', color: '#C1A470', match: /東京メトロ有楽町線/, headway: { peak: 200, off: 360 } },
  { id: 'z', en: 'Hanzomon', zh: '半藏門線', color: '#8F76D6', match: /東京メトロ半蔵門線/, headway: { peak: 180, off: 300 } },
  { id: 'n', en: 'Namboku', zh: '南北線', color: '#00AC9B', match: /東京メトロ南北線/, headway: { peak: 240, off: 420 } },
  { id: 'f', en: 'Fukutoshin', zh: '副都心線', color: '#9C5E31', match: /^東京メトロ副都心線/, headway: { peak: 180, off: 360 } },
  { id: 'a', en: 'Asakusa', zh: '淺草線', color: '#E85298', match: /^都営浅草線/, headway: { peak: 240, off: 420 } },
  { id: 'i', en: 'Mita', zh: '三田線', color: '#0079C2', match: /^都営三田線/, headway: { peak: 240, off: 420 } },
  { id: 's', en: 'Shinjuku', zh: '新宿線', color: '#6CBB5A', match: /^都営新宿線/, headway: { peak: 240, off: 420 } },
  { id: 'e', en: 'Oedo', zh: '大江戶線', color: '#B6007A', match: /^都営大江戸線/, headway: { peak: 240, off: 360 } },
];

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let md = 0, mi = -1;
    const [ay, ax] = pts[a], [by, bx] = pts[b];
    const dy = by - ay, dx = bx - ax, len2 = dy * dy + dx * dx || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((pts[i][0] - ay) * dy + (pts[i][1] - ax) * dx) / len2));
      const py = ay + t * dy, px = ax + t * dx;
      const d = (pts[i][0] - py) ** 2 + (pts[i][1] - px) ** 2;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol * tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const KY = 111.32, KX = 111.32 * Math.cos(35.68 * Math.PI / 180);

function projectToPolyline(poly, lat, lon) {
  const lens = [0];
  for (let i = 1; i < poly.length; i++) {
    const dy = (poly[i][0] - poly[i - 1][0]) * KY, dx = (poly[i][1] - poly[i - 1][1]) * KX;
    lens.push(lens[i - 1] + Math.hypot(dy, dx));
  }
  const total = lens[lens.length - 1] || 1;
  let best = { u: 0, d2: Infinity, km: 0 };
  for (let i = 0; i < poly.length - 1; i++) {
    const [ay, ax] = poly[i], [by, bx] = poly[i + 1];
    const dy = by - ay, dx = bx - ax, len2 = dy * dy + dx * dx || 1e-12;
    const t = Math.max(0, Math.min(1, ((lat - ay) * dy + (lon - ax) * dx) / len2));
    const py = ay + t * dy, px = ax + t * dx;
    const ddy = (lat - py) * KY, ddx = (lon - px) * KX;
    const d2 = ddy * ddy + ddx * ddx;
    if (d2 < best.d2) best = { u: (lens[i] + t * (lens[i + 1] - lens[i])) / total, d2, km: lens[i] + t * (lens[i + 1] - lens[i]) };
  }
  best.total = total;
  return best;
}
const covKey = (lat, lon) => `${Math.round(lat * 700)}:${Math.round(lon * 700)}`;

const osmRoutes = JSON.parse(fs.readFileSync(P('tools/osm-routes.json'), 'utf8'));
const osmStations = JSON.parse(fs.readFileSync(P('tools/osm-stations.json'), 'utf8'))
  .filter(s => s.tags.station === 'subway');

// ---- branches per line (greedy coverage over relation polylines) ----
const routeBranches = {};
for (const L of LINES) {
  const cands = osmRoutes.filter(r => L.match.test(r.tags.name || '') && !/siding|depot|switch|yard/i.test(r.tags.name || ''))
    .map(r => r.polyline).sort((a, b) => b.length - a.length);
  const covered = new Set(); const picked = [];
  for (const pts of cands) {
    let fresh = 0;
    for (const [lat, lon] of pts) if (!covered.has(covKey(lat, lon))) fresh++;
    if (picked.length === 0 || (fresh / pts.length > 0.04 && fresh > 8)) {
      picked.push(pts);
      for (const [lat, lon] of pts) covered.add(covKey(lat, lon));
    }
    if (picked.length >= 6) break;
  }
  routeBranches[L.id] = picked.map(pts => simplify(pts, 0.00006));
  console.log(`${L.id} ${L.zh}: ${cands.length} relations -> ${picked.length} branches`);
}

// ---- stations: assign to lines by distance to any branch polyline ----
const ASSIGN_KM = 0.22;
const stations = [];        // {name_zh, name_en, lat, lon, routes:Set}
for (const n of osmStations) {
  const routes = new Set();
  for (const L of LINES) {
    for (const poly of routeBranches[L.id] || []) {
      if (projectToPolyline(poly, n.lat, n.lon).d2 < ASSIGN_KM * ASSIGN_KM) { routes.add(L.id); break; }
    }
  }
  if (!routes.size) continue;
  stations.push({ name_zh: n.tags.name || n.tags['name:en'] || '?', name_en: n.tags['name:en'] || n.tags.name || '?', lat: n.lat, lon: n.lon, routes });
}
// dedupe stations that appear as multiple nodes (per-line platforms): same name within 500 m
const dedup = [];
for (const s of stations) {
  const twin = dedup.find(d => d.name_zh === s.name_zh && Math.hypot((d.lat - s.lat) * KY, (d.lon - s.lon) * KX) < 0.5);
  if (twin) { s.routes.forEach(r => twin.routes.add(r)); continue; }
  dedup.push(s);
}
console.log(`stations: ${stations.length} nodes -> ${dedup.length} after dedupe`);

const points = dedup.map(s => ({ name_zh: s.name_zh, name_en: s.name_en, lng: +s.lon.toFixed(5), lat: +s.lat.toFixed(5), r: [...s.routes] }));
const stationIndexByName = {}; dedup.forEach((s, i) => stationIndexByName[s.name_zh] = i);

// ---- lines (one entry per branch; only branch 0 is named — see london-tube-3d) ----
const lines = [];
for (const L of LINES) {
  (routeBranches[L.id] || []).forEach((poly, bi) => lines.push({
    name_zh: bi === 0 ? L.zh : ' ', name_en: bi === 0 ? L.en : ' ',
    color: L.color, path: poly.map(([lat, lon]) => [+lon.toFixed(5), +lat.toFixed(5)]),
    route: L.id, branch: bi,
  }));
}

// ---- schedule: headway-reconstructed weekday trips over real station sequences ----
const schedule = [];
for (const L of LINES) {
  let n = 0;
  (routeBranches[L.id] || []).forEach((poly, bi) => {
    // stations on this branch, ordered by position along it
    const seq = dedup
      .map((s, i) => ({ i, s, p: projectToPolyline(poly, s.lat, s.lon) }))
      .filter(x => x.s.routes.has(L.id) && x.p.d2 < ASSIGN_KM * ASSIGN_KM)
      .sort((a, b) => a.p.u - b.p.u);
    if (seq.length < 2) return;
    const hop = [];   // seconds between consecutive stations, from real along-track distance
    for (let k = 1; k < seq.length; k++) {
      const km = (seq[k].p.km || seq[k].p.u * seq[k].p.total) - (seq[k - 1].p.km || seq[k - 1].p.u * seq[k - 1].p.total);
      hop.push(Math.max(75, Math.min(330, Math.round(45 + km * 62))));
    }
    const first = L.first ?? 5 * 3600, last = L.last ?? 24 * 3600;
    for (const dirSeq of [seq, [...seq].reverse()]) {
      let k = 0;
      for (const [b0, b1, hw] of BANDS(L.headway.peak, L.headway.off)) {
        for (let dep = Math.max(b0, first); dep < Math.min(b1, last); dep += hw) {
          const d = dep + (k++ % 3) * 45;               // jitter so parallel lines don't pulse in sync
          let t = d;
          const stops = dirSeq.map((x, j) => {
            if (j > 0) t += (dirSeq === seq ? hop[j - 1] : hop[hop.length - j]);
            return [+x.p.u.toFixed(4), t, x.i];
          });
          schedule.push({ r: L.id, b: bi, s: stops });
          n++;
        }
      }
    }
  });
  console.log(`${L.id}: ${n} reconstructed trips`);
}

fs.writeFileSync(P('tools/terrain-data.json'), JSON.stringify({ points, lines, schedule }));
console.log(`points: ${points.length}`);
console.log(`lines: ${lines.length}`);
console.log(`schedule: ${schedule.length} trips, ${schedule.reduce((a, t) => a + t.s.length, 0)} stop-events`);
console.log('lng range', Math.min(...points.map(p => p.lng)), Math.max(...points.map(p => p.lng)));
console.log('lat range', Math.min(...points.map(p => p.lat)), Math.max(...points.map(p => p.lat)));
