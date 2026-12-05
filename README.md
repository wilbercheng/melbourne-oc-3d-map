# Melbourne Owners Corporation Map

Interactive 3D map of Melbourne owners-corporation buildings, drawn as schematic models at suburb centre. Click a site on the map or in the list to open a small model you can turn, zoom and drag.

## Why

A compact view of a property portfolio: where the sites sit across greater Melbourne, and whether each one is a townhouse row or an apartment building. The map is meant to be read at a glance, then tilted and rotated like a city model. The detail panel shows a closer schematic of the selected building.

Building types and heights are illustrative estimates, not surveyed measurements. The page states this as: **Building scale is indicative**.

Lot counts as at 20 November 2026. Budgets: latest figure found as at 4 December 2026; past years are marked.

## Live demo

<https://wilbercheng.github.io/melbourne-oc-3d-map/>

## Tech stack

- [MapLibre GL JS](https://maplibre.org/) for the map, camera and city 3D extrusion
- [OpenFreeMap](https://openfreemap.org/) Liberty tiles, including the city's 3D buildings, with no API key
- [three.js](https://threejs.org/) for the interactive building model in the detail panel
- OpenStreetMap Nominatim for suburb-centre coordinates (used only when preparing the data file)
- A static page: HTML, CSS and JavaScript, plus a small Python helper

All front-end libraries are loaded from a public CDN. There is no paid API and no API key.

## Screenshots

A view of all 69 sites across greater Melbourne, with the searchable list and header totals:

![Map of Melbourne with owners-corporation sites and the building list](docs/map-3d.png)

The header, including lot and budget notes:

![Header with building, suburb and lot totals](docs/header.png)

A townhouse row in the detail panel:

![Townhouse model in the detail panel](docs/model-townhouse.png)

A 12-storey apartment model in the detail panel, with lots for each owners corporation:

![Apartment model in the detail panel](docs/model-foundation.png)

A 5-storey apartment model in the detail panel:

![Five-storey apartment model in the detail panel](docs/model-apartment-5.png)

Mobile layout:

![Mobile layout of the map and building list](docs/mobile.png)

Turning the apartment model:

![Turning the selected building model](docs/model-rotate.gif)

## Run it locally

The page uses only relative paths, so it also works when served from a GitHub Pages project URL such as `/melbourne-oc-3d-map/`.

```bash
python3 -m http.server 8080
```

Then open <http://127.0.0.1:8080/>.

Right-drag or Ctrl-drag the map to rotate, and use the pitch control to tilt. The opening view turns slowly until you touch the map. Search or filter the list, then select a building to fly to it and open the model. **Show all** frames every site across greater Melbourne. If `data/buildings.json` is an empty list, the city map still opens and the header reads "Portfolio data coming soon".

## Building data

The live data file is [`data/buildings.json`](data/buildings.json). Each record has `id`, `name`, `suburb`, `type` (`townhouse` or `apartment`), `storeys`, `lat` and `lng`. Lot counts are included, as at 20 November 2026. Where a site has more than one owners corporation, `ocs` lists each one. An optional `budget` records only the latest amount found, its status (Adopted, Proposed, or Interim resolution), and its budget year. Past years are marked. Amounts are not estimated; if no verified figure was found, the panel shows a dash.

The current list has 69 buildings across 49 Melbourne suburbs: 36 townhouses and 33 apartment buildings, and 1,345 lots (using the first owners corporation where a site has more than one). Types and storey heights are illustrative estimates, not surveyed measurements. The map labels this as "Building scale is indicative". Lot counts as at 20 November 2026. Budgets: latest figure found as at 4 December 2026; past years are marked.

To refresh the file from a CSV with columns `name`, `suburb`, `type` and `storeys`:

```bash
python3 tools/geocode.py path/to/buildings.csv data/buildings.json
```

Each point is placed at the suburb centre, with a short deterministic offset so two sites in the same suburb do not sit on top of each other. Apartment models use `height = storeys × 3.2 m` with alternating floor bands, windows and a roof. Townhouses are drawn as a short row of attached two-storey units. These shapes are schematic, and the storey heights are illustrative estimates, not surveyed. They are not real building footprints.

## Data privacy

Locations are suburb-level only. Lot counts (as at 20 November 2026) and the latest budget figure found as at 4 December 2026 are shown, with past years marked. The project does not include street numbers, plan or title numbers, owner names, manager names, or photographs.

## Project structure

```
index.html                 page shell
src/styles.css             layout and typography
src/map.js                 map, list, camera and selection
src/model-view.js          interactive building model
data/suburb-centroids.json cached suburb centres
data/buildings.json        data the page reads
tools/geocode.py           CSV to buildings.json
docs/                      screenshots and rotation clips
LICENSE                    MIT
```

Suggested GitHub repository name: `melbourne-oc-3d-map`.

## Licence

MIT, Copyright (c) 2026 Wilber Cheng.

by Wilber Cheng
