const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const DATA_URL = "data/buildings.json";
const STOREY_M = 3.2;
const ACCENT = "#c45c26";
const ACCENT_BAND = "#f1c7a8";
const ROW_DARK = "#a63d16";
const ROOF = "#7a3016";
const START_VIEW = {
  center: [144.9638, -37.8215],
  zoom: 15.35,
  pitch: 58,
  bearing: -18,
};

const map = new maplibregl.Map({
  container: "map",
  style: STYLE_URL,
  center: START_VIEW.center,
  zoom: START_VIEW.zoom,
  pitch: START_VIEW.pitch,
  bearing: START_VIEW.bearing,
  maxPitch: 75,
  minZoom: 9,
  maxZoom: 18,
  attributionControl: true,
});

map.addControl(
  new maplibregl.NavigationControl({ visualizePitch: true }),
  "bottom-right"
);

window.ocMap = map;

let autoRotate = true;
let buildings = [];

function stopRotate() {
  autoRotate = false;
}
window.ocStopRotate = stopRotate;

["mousedown", "touchstart", "wheel", "dragstart", "rotatestart", "pitchstart"].forEach(
  (eventName) => {
    map.on(eventName, stopRotate);
  }
);

let lastTick = performance.now();
function tick(now) {
  if (autoRotate) {
    const dt = Math.min(0.05, (now - lastTick) / 1000);
    map.setBearing(map.getBearing() + dt * 3.2);
  }
  lastTick = now;
  requestAnimationFrame(tick);
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function metresToLngLat(lat, lng, east, north) {
  const dLat = north / 111320;
  const dLng =
    east / (111320 * Math.max(0.3, Math.abs(Math.cos((lat * Math.PI) / 180))));
  return [lng + dLng, lat + dLat];
}

function rectangleRing(lat, lng, width, depth, yawDeg, inset) {
  const halfW = (width - (inset || 0) * 2) / 2;
  const halfD = (depth - (inset || 0) * 2) / 2;
  const rad = (yawDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
  ].map(([x, y]) => {
    const east = x * cos - y * sin;
    const north = x * sin + y * cos;
    return metresToLngLat(lat, lng, east, north);
  });
  corners.push(corners[0]);
  return corners;
}

function polygonFeature(properties, ring) {
  return {
    type: "Feature",
    properties,
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}

function sharedProps(building) {
  return {
    name: building.name,
    suburb: building.suburb,
    type: building.type,
    storeys: building.storeys,
  };
}

function apartmentFeatures(building) {
  const yaw = hashString(building.name) % 90;
  const storeys = building.storeys;
  const width = 18 + Math.min(storeys, 24) * 0.35;
  const depth = 15 + Math.min(storeys, 24) * 0.25;
  const ring = rectangleRing(building.lat, building.lng, width, depth, yaw, 0);
  const features = [];
  for (let floor = 0; floor < storeys; floor += 1) {
    features.push(
      polygonFeature(
        {
          ...sharedProps(building),
          base: floor * STOREY_M,
          height: (floor + 1) * STOREY_M,
          color: floor % 2 === 0 ? ACCENT : ACCENT_BAND,
        },
        ring
      )
    );
  }
  features.push(
    polygonFeature(
      {
        ...sharedProps(building),
        base: storeys * STOREY_M,
        height: storeys * STOREY_M + 1.2,
        color: ROOF,
      },
      rectangleRing(building.lat, building.lng, width, depth, yaw, 1.2)
    )
  );
  return features;
}

function townhouseFeatures(building) {
  const hash = hashString(building.name + "|" + building.suburb);
  const units = 3 + (hash % 4);
  const yaw = (hash % 180) - 90;
  const unitWidth = 7.2;
  const unitDepth = 11.5;
  const gap = 0.9;
  const baseHeight = Math.max(2, building.storeys) * STOREY_M;
  const totalWidth = units * unitWidth + (units - 1) * gap;
  const rad = (yaw * Math.PI) / 180;
  const features = [];
  for (let i = 0; i < units; i += 1) {
    const localEast = -totalWidth / 2 + unitWidth / 2 + i * (unitWidth + gap);
    const [lng, lat] = metresToLngLat(
      building.lat,
      building.lng,
      localEast * Math.cos(rad),
      localEast * Math.sin(rad)
    );
    const height = i % 2 === 0 ? baseHeight : baseHeight + 0.9;
    const ring = rectangleRing(lat, lng, unitWidth, unitDepth, yaw, 0);
    features.push(
      polygonFeature(
        {
          ...sharedProps(building),
          base: 0,
          height,
          color: i % 2 === 0 ? ACCENT : ROW_DARK,
        },
        ring
      )
    );
    features.push(
      polygonFeature(
        {
          ...sharedProps(building),
          base: height,
          height: height + 0.75,
          color: ROOF,
        },
        rectangleRing(lat, lng, unitWidth, unitDepth, yaw, 0.8)
      )
    );
  }
  return features;
}

function genericFeatures(building) {
  const yaw = hashString(building.name + "|" + building.suburb) % 90;
  const width = 16;
  const depth = 12;
  const height = 3 * STOREY_M;
  const ring = rectangleRing(building.lat, building.lng, width, depth, yaw, 0);
  return [
    polygonFeature(
      {
        ...sharedProps(building),
        base: 0,
        height,
        color: ACCENT,
      },
      ring
    ),
    polygonFeature(
      {
        ...sharedProps(building),
        base: height,
        height: height + 1.0,
        color: ROOF,
      },
      rectangleRing(building.lat, building.lng, width, depth, yaw, 1.0)
    ),
  ];
}

function toFeatures(list) {
  const features = [];
  list.forEach((building) => {
    const storeys = Number(building.storeys);
    if (building.type === "townhouse" && storeys >= 1) {
      features.push(...townhouseFeatures(building));
    } else if (building.type === "apartment" && storeys >= 1) {
      features.push(...apartmentFeatures(building));
    } else {
      features.push(...genericFeatures(building));
    }
  });
  return features;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fillStats(list) {
  const suburbs = new Set(list.map((item) => item.suburb));
  const townhouses = list.filter((item) => item.type === "townhouse").length;
  const apartments = list.filter((item) => item.type === "apartment").length;
  document.getElementById("stat-buildings").textContent = String(list.length);
  document.getElementById("stat-townhouses").textContent = String(townhouses);
  document.getElementById("stat-apartments").textContent = String(apartments);
  document.getElementById("stat-suburbs").textContent = String(suburbs.size);
  const scaleNote = document.getElementById("scale-note");
  const emptyNote = document.getElementById("empty-note");
  const hasData = list.length > 0;
  if (scaleNote) {
    scaleNote.hidden = !hasData;
  }
  if (emptyNote) {
    emptyNote.hidden = hasData;
  }
}

function frameAll(duration) {
  if (!buildings.length) {
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  buildings.forEach((item) => bounds.extend([item.lng, item.lat]));
  const camera = map.cameraForBounds(bounds, {
    padding: { top: 130, bottom: 48, left: 48, right: 48 },
    maxZoom: 11.3,
  });
  if (!camera) {
    return;
  }
  map.easeTo({
    center: camera.center,
    zoom: Math.min(camera.zoom, 11.3),
    bearing: -22,
    pitch: 48,
    duration: duration,
    essential: true,
  });
}

function showAllOpening() {
  frameAll(0);
}

function showAll() {
  stopRotate();
  frameAll(1400);
}

function applyLight() {
  try {
    map.setLight({
      anchor: "viewport",
      color: "#fff6ea",
      intensity: 0.55,
      position: [1.15, 210, 40],
    });
  } catch (err) {
    /* older style light is optional */
  }
  try {
    map.setSky({
      "sky-color": "#7eafd1",
      "sky-horizon-blend": 0.55,
      "horizon-color": "#ead9bf",
      "horizon-fog-blend": 0.6,
      "fog-color": "#e6e1d8",
      "fog-ground-blend": 0.35,
    });
  } catch (err) {
    /* sky is optional */
  }
}

function bindPopup() {
  function openPopup(event) {
    const props = event.features[0].properties;
    const kind =
      props.type === "townhouse"
        ? "Townhouse"
        : props.type === "apartment"
          ? "Apartment building"
          : "";
    const html =
      '<div class="popup-card">' +
      "<h2>" +
      escapeHtml(props.name) +
      "</h2>" +
      '<p class="popup-suburb">' +
      escapeHtml(props.suburb) +
      "</p>" +
      (kind
        ? '<p class="popup-meta">' + kind + "</p>"
        : "") +
      "</div>";
    new maplibregl.Popup({ closeButton: true, maxWidth: "260px", offset: 18 })
      .setLngLat(event.lngLat)
      .setHTML(html)
      .addTo(map);
  }
  map.on("click", "oc-sites", openPopup);
  map.on("click", "oc-points", openPopup);
}

map.on("load", () => {
  applyLight();
  fetch(DATA_URL)
    .then((response) => {
      if (!response.ok) {
        throw new Error("Could not read building data");
      }
      return response.json();
    })
    .then((data) => {
      buildings = Array.isArray(data) ? data : data.buildings || [];
      fillStats(buildings);
      map.addSource("oc-sites", {
        type: "geojson",
        data: { type: "FeatureCollection", features: toFeatures(buildings) },
      });
      map.addSource("oc-points", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: buildings.map((item) => ({
            type: "Feature",
            properties: sharedProps(item),
            geometry: { type: "Point", coordinates: [item.lng, item.lat] },
          })),
        },
      });
      map.addLayer({
        id: "oc-sites",
        type: "fill-extrusion",
        source: "oc-sites",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 0.96,
          "fill-extrusion-vertical-gradient": true,
        },
      });
      map.addLayer({
        id: "oc-points",
        type: "circle",
        source: "oc-points",
        paint: {
          "circle-color": ACCENT,
          "circle-stroke-color": "#fff8f0",
          "circle-stroke-width": 1.15,
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            3.2,
            11,
            5.5,
            14,
            4,
          ],
          "circle-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            13.2,
            0.95,
            14.4,
            0,
          ],
          "circle-stroke-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            13.2,
            1,
            14.4,
            0,
          ],
        },
      });
      bindPopup();
      document.getElementById("show-all").addEventListener("click", showAll);
      if (buildings.length) {
        showAllOpening();
      }
      document.documentElement.dataset.mapReady = "true";
      requestAnimationFrame(tick);
    })
    .catch((err) => {
      document.querySelector(".tagline").textContent = err.message;
    });
});
