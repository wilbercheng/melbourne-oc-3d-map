# Melbourne Owners Corporation Map

Interactive 3D map of Melbourne owners-corporation buildings, drawn as schematic models at suburb centre.

## Why

A compact view of a property portfolio: where the sites sit across greater Melbourne, and whether each one is a townhouse row or an apartment building. The map is meant to be read at a glance, then tilted and rotated like a city model.

Building types and heights are illustrative estimates, not surveyed measurements. The page states this as: **Building scale is indicative**.

## Live demo

<https://wilbercheng.github.io/melbourne-oc-3d-map/>

## Tech stack

- [MapLibre GL JS](https://maplibre.org/) for the globe, camera and 3D extrusion
- [OpenFreeMap](https://openfreemap.org/) Liberty tiles, including the city's 3D buildings, with no API key
- OpenStreetMap Nominatim for suburb-centre coordinates (used only when preparing the data file)
- A static page: HTML, CSS and JavaScript, plus a small Python helper

## Screenshots

A pitched view of all 69 sites across greater Melbourne:

![Map of Melbourne with owners-corporation sites](docs/map-3d.png)

Clicking a model shows the building name, suburb and type. Building scale is indicative.

![Popup with building name, suburb and type](docs/popup.png)

Slow rotation of the opening view:

![Rotating camera around the Melbourne map](docs/rotate.gif)

## Run it locally

The page uses only relative paths, so it also works when served from a GitHub Pages project URL such as `/melbourne-oc-3d-map/`.

```bash
python3 -m http.server 8080
```

Then open <http://127.0.0.1:8080/>.

Right-drag or Ctrl-drag to rotate, and drag with the right mouse button or the pitch control to tilt. The opening view turns slowly until you touch the map. **Show all** frames every site across greater Melbourne. If `data/buildings.json` is an empty list, the city map still opens and the header reads "Portfolio data coming soon".

## Building data

The live data file is [`data/buildings.json`](data/buildings.json). Each record has `id`, `name`, `suburb`, `type` (`townhouse` or `apartment`), `storeys`, `lat` and `lng`.

The current list has 69 buildings across 49 Melbourne suburbs: 36 townhouses and 33 apartment buildings. Types and storey heights are illustrative estimates, not surveyed measurements. The map labels this as "Building scale is indicative".

To refresh the file from a CSV with columns `name`, `suburb`, `type` and `storeys`:

```bash
python3 tools/geocode.py path/to/buildings.csv data/buildings.json
```

Each point is placed at the suburb centre, with a short deterministic offset so two sites in the same suburb do not sit on top of each other. Apartment models use `height = storeys × 3.2 m` with alternating floor bands. Townhouses are drawn as a short row of attached two-storey units. These shapes are schematic, and the storey heights are illustrative estimates, not surveyed. They are not real building footprints.

## Data privacy

Locations are suburb-level only. The project does not include street numbers, plan or title numbers, owner names, dollar amounts, lot counts, or photographs.

## Project structure

```
index.html                 page shell
src/styles.css             layout and typography
src/map.js                 map, models, camera and popups
data/suburb-centroids.json cached suburb centres
data/buildings.json        data the page reads
tools/geocode.py           CSV to buildings.json
docs/                      screenshots and rotation clip
LICENSE                    MIT
```

Suggested GitHub repository name: `melbourne-oc-3d-map`.

## Licence

MIT, Copyright (c) 2026 Wilber Cheng.

by Wilber Cheng
