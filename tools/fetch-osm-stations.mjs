#!/usr/bin/env node
// Fetch OSM station nodes for the city bbox (query file argv[2], `out body;` on nodes)
// and write tools/osm-stations.json: [{id, lat, lon, tags}]. City-agnostic; the city's
// gen script filters and assigns them to lines by distance.
import fs from 'fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const query = fs.readFileSync(resolve(root, process.argv[2]), 'utf8');
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let data = null;
for (const url of MIRRORS) {
  try {
    console.log('POST ' + url + ' …');
    const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': '3d-transit-maps/1.0 (github.com/icomppower)' } });
    if (!res.ok) { console.log('  ' + res.status); continue; }
    data = await res.json(); break;
  } catch (e) { console.log('  ' + e.message); }
}
if (!data) { console.error('all Overpass mirrors failed'); process.exit(1); }
const out = data.elements.filter(e => e.type === 'node')
  .map(n => ({ id: n.id, lat: n.lat, lon: n.lon, tags: n.tags || {} }));
fs.writeFileSync(resolve(root, process.argv[3] || 'tools/osm-stations.json'), JSON.stringify(out));
console.log(`wrote ${process.argv[3] || 'tools/osm-stations.json'} (${out.length} nodes)`);
