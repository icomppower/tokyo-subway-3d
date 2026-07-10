#!/usr/bin/env node
// Generic OSM route-relation fetcher + stitcher (shared across the 3D Transit Maps series).
// Reads an Overpass QL query from the file given as argv[2] (must use `out geom;`), stitches
// each returned route relation's rail ways into one continuous polyline, and writes
// tools/osm-routes.json: [{id, tags, polyline:[[lat,lon],...] , gaps}].
//
//   node tools/fetch-osm-routes.mjs tools/overpass-query.txt
//
// Stitching: walk the relation's way members in order (skipping stop/platform roles);
// append each way forward or reversed depending on which endpoint continues the chain.
// If neither endpoint is within JOIN_KM of the chain tail, try the chain head (relation
// listed backwards), else record a gap and jump — `gaps` counts those discontinuities.
import fs from 'fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const queryFile = process.argv[2];
if (!queryFile) { console.error('usage: node tools/fetch-osm-routes.mjs <overpass-query.txt>'); process.exit(2); }
const query = fs.readFileSync(resolve(root, queryFile), 'utf8');

const KY = 111.32;
const kmBetween = (a, b) => {
  const kx = 111.32 * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
  return Math.hypot((a[0] - b[0]) * KY, (a[1] - b[1]) * kx);
};
const JOIN_KM = 0.25;

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
let data = null;
for (const url of MIRRORS) {
  try {
    console.log('POST ' + url + ' …');
    const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded',
                 'User-Agent': '3d-transit-maps/1.0 (github.com/icomppower)' } });
    if (!res.ok) { console.log('  ' + res.status + ' ' + (await res.text()).slice(0, 200)); continue; }
    data = await res.json();
    break;
  } catch (e) { console.log('  ' + e.message); }
}
if (!data) { console.error('all Overpass mirrors failed'); process.exit(1); }

const out = [];
for (const rel of data.elements.filter(e => e.type === 'relation')) {
  const ways = (rel.members || []).filter(m =>
    m.type === 'way' && m.geometry && m.geometry.length > 1 &&
    !/stop|platform|entrance|station/.test(m.role || ''));
  if (!ways.length) continue;
  let chain = ways[0].geometry.map(g => [g.lat, g.lon]);
  let gaps = 0;
  for (let i = 1; i < ways.length; i++) {
    let pts = ways[i].geometry.map(g => [g.lat, g.lon]);
    const tail = chain[chain.length - 1], head = chain[0];
    const dTF = kmBetween(tail, pts[0]), dTL = kmBetween(tail, pts[pts.length - 1]);
    const dHF = kmBetween(head, pts[0]), dHL = kmBetween(head, pts[pts.length - 1]);
    const min = Math.min(dTF, dTL, dHF, dHL);
    if (min > JOIN_KM) { gaps++; chain.push(...pts); continue; }   // discontinuity — keep going, flag it
    if (min === dTF) chain.push(...pts.slice(1));
    else if (min === dTL) chain.push(...pts.reverse().slice(1));
    else if (min === dHF) { chain.reverse(); chain.push(...pts.slice(1)); }
    else { chain = pts.slice(0, -1).concat(chain); }
  }
  out.push({ id: rel.id, tags: rel.tags || {}, gaps, polyline: chain.map(([la, lo]) => [+la.toFixed(6), +lo.toFixed(6)]) });
  console.log(`rel ${rel.id} "${(rel.tags || {}).name || ''}" ways:${ways.length} pts:${chain.length} gaps:${gaps}`);
}
const outFile = process.argv[3] || 'tools/osm-routes.json';
fs.writeFileSync(resolve(root, outFile), JSON.stringify(out));
console.log(`wrote ${outFile} (${out.length} relations)`);
