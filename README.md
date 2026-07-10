# Tokyo Subway 3D — 東京地鐵立體路網

Interactive 3D map of **all 13 Tokyo subway lines** (東京メトロ 9 + 都営地下鉄 4) over **real terrain** (Esri World Imagery + AWS Terrarium elevation) — same engine as [HK MTR 3D](https://icomppower.github.io/hk-mtr-3d) v2 / [SF Bay Area 3D](https://icomppower.github.io/sf-bay-transit-3d) / [London Tube 3D](https://icomppower.github.io/london-tube-3d) / [Taipei Metro 3D](https://icomppower.github.io/taipei-metro-3d) (`cinematic-3d-battle-engine`). Click any station for its next departures; live trains run on a headway-reconstructed weekday timetable at Tokyo's actual current local time.

**Live:** https://icomppower.github.io/tokyo-subway-3d

## What's real vs. approximated

- **Real**: track geometry and all 218 stations from OSM (© OpenStreetMap contributors, ODbL) — Ginza, Marunouchi (+Honancho spur), Hibiya, Tozai, Chiyoda (+Kita-Ayase spur), Yurakucho, Hanzomon, Namboku, Fukutoshin, Asakusa, Mita, Shinjuku, Oedo.
- **Headway-reconstructed**: the timetable. ODPT's official GTFS/timetables require an access token, so trips are generated at official-style peak/off-peak headways per line over the real station sequences, hop times derived from real track distances. Upgradeable to real per-trip times with a free ODPT developer token.
- **Not drawn**: through-running beyond the subway proper (Tokyu/Tobu/Seibu/JR sections).
- **Not modeled**: tunnel depth — every line sits on the real SRTM terrain surface.
- Full sourcing and caveats are in the map's own Notes panel (data.js `notes`).

## Rebuild

1. `node tools/fetch-osm-routes.mjs tools/overpass-query.txt` — fetch + stitch OSM route relations into `tools/osm-routes.json`.
2. `node tools/fetch-osm-stations.mjs tools/overpass-stations.txt` — fetch station nodes into `tools/osm-stations.json`.
3. `node tools/gen-tokyo-data.mjs` — branches, station assignment, headway-reconstructed schedule → `tools/terrain-data.json`.
4. `node tools/build-data.mjs` — assembles `data.js`.
5. `node tools/validate.mjs data.js` — checks the engine's data contract.
6. Tiles (`lib/tiles/` IS committed): `node tools/fetch_tiles.mjs` (zoom 13, 260 tiles).
7. `node tools/serve.js` to preview locally.

## Backlog

- Real per-trip timetables via a free ODPT developer token (developer.odpt.org) — Tokyo Metro + Toei both publish full GTFS there.
- Rinkai line / Yurikamome as extra layers.
- Through-running services beyond subway termini.
