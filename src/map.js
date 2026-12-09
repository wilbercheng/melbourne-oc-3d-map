import { showBuildingModel, hideBuildingModel, resizeBuildingModel } from "./model-view.js";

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
  attributionControl: {
    customAttribution: "Building footprints © OpenStreetMap contributors",
  },
});

map.addControl(
  new maplibregl.NavigationControl({ visualizePitch: true }),
  "bottom-right"
);

window.ocMap = map;

let autoRotate = true;
let buildings = [];
let selectedId = "";
let hoverId = "";
let typeFilter = "all";
let searchText = "";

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
    const eastM = x * cos - y * sin;
    const northM = x * sin + y * cos;
    return metresToLngLat(lat, lng, eastM, northM);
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

function displayName(building) {
  return building.address || building.name;
}

function sharedProps(building) {
  return {
    id: building.id,
    name: building.name,
    address: displayName(building),
    suburb: building.suburb,
    type: building.type,
    storeys: building.storeys,
  };
}

function footprintSize(building, fallbackW, fallbackD) {
  const w = Number(building.footprint_w) || fallbackW;
  const d = Number(building.footprint_d) || fallbackD;
  return [Math.max(6, Math.min(w, 120)), Math.max(5, Math.min(d, 80))];
}

function buildingYaw(building, fallback) {
  return Number.isFinite(Number(building.bearing)) ? Number(building.bearing) : fallback;
}

function apartmentFeatures(building) {
  const storeys = Math.max(1, Number(building.storeys) || 3);
  const yaw = buildingYaw(building, hashString(building.name) % 90);
  const [width, depth] = footprintSize(
    building,
    18 + Math.min(storeys, 24) * 0.35,
    15 + Math.min(storeys, 24) * 0.25
  );
  const outline = Array.isArray(building.footprint) && building.footprint.length >= 4
    ? building.footprint
    : null;
  const ring = outline || rectangleRing(building.lat, building.lng, width, depth, yaw, 0);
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
      outline || rectangleRing(building.lat, building.lng, width, depth, yaw, 1.2)
    )
  );
  return features;
}

function townhouseUnits(building, hash) {
  const lots = Number(building.lots);
  if (Number.isFinite(lots) && lots >= 2) {
    return Math.min(8, Math.round(lots));
  }
  return 3 + (hash % 4);
}

function townhouseFeatures(building) {
  const hash = hashString(building.name + "|" + building.suburb);
  const units = townhouseUnits(building, hash);
  const yaw = buildingYaw(building, (hash % 180) - 90);
  const gap = 0.9;
  const [rowLength, rowDepth] = footprintSize(building, units * 8.1, 11.5);
  const unitWidth = Math.max(4.5, (rowLength - (units - 1) * gap) / units);
  const unitDepth = Math.max(7, Math.min(rowDepth, 16));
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

function typeLabel(type) {
  return type === "townhouse" ? "Townhouse" : "Apartment building";
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "—";
  }
  const sign = number < 0 ? "-" : "";
  const absolute = Math.abs(number);
  const [whole, fraction] = absolute.toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const amount = fraction === "00" ? grouped : grouped + "." + fraction;
  return sign + "$" + amount;
}

function formatBudget(budget) {
  if (!budget) {
    return "—";
  }
  const hasAdmin = budget.admin != null;
  const hasMaint = budget.maint != null;
  const hasTotal = budget.total != null;
  if (!hasAdmin && !hasTotal) {
    return "—";
  }
  const parts = [];
  if (hasAdmin && hasMaint) {
    parts.push("Admin fund " + formatMoney(budget.admin));
    parts.push("Maintenance fund " + formatMoney(budget.maint));
    if (hasTotal) {
      let total = "total " + formatMoney(budget.total);
      if (budget.gst === "plus") {
        total += " +GST";
      }
      parts.push(total);
    } else if (budget.gst === "plus") {
      parts[0] += " +GST";
    }
  } else if (hasAdmin) {
    let admin = "Admin fund " + formatMoney(budget.admin);
    if (budget.gst === "plus") {
      admin += " +GST";
    }
    parts.push(admin);
  } else {
    let total = formatMoney(budget.total);
    if (budget.gst === "plus") {
      total += " +GST";
    }
    parts.push(total);
  }
  if (budget.gst === "free") {
    parts.push("GST-free");
  }
  if (budget.status) {
    parts.push(budget.status);
  }
  if (budget.pastYear) {
    parts.push("Past year");
  }
  if (budget.period) {
    parts.push(budget.period);
  }
  if (budget.noMaintFund) {
    parts.push("no Maintenance Fund");
  } else if (budget.maintZero) {
    parts.push("Maintenance Fund $0");
  }
  return parts.join(" · ");
}

function buildingLotTotal(building) {
  const groups = building.ocs;
  if (Array.isArray(groups) && groups.length) {
    const primary = groups.find((item) => item.oc === "OC1");
    if (primary && primary.lots != null) {
      return Number(primary.lots) || 0;
    }
    return groups.reduce((sum, item) => sum + (Number(item.lots) || 0), 0);
  }
  if (building.lots == null) {
    return 0;
  }
  return Number(building.lots) || 0;
}

function addFact(list, label, value) {
  const wrap = document.createElement("div");
  wrap.className = "fact";
  const term = document.createElement("dt");
  term.textContent = label;
  const detail = document.createElement("dd");
  detail.textContent = value;
  if (value === "—") {
    detail.classList.add("is-empty");
  }
  wrap.append(term, detail);
  list.append(wrap);
}

function fillModelFacts(building) {
  const list = document.getElementById("model-facts");
  if (!list) {
    return;
  }
  list.replaceChildren();
  addFact(list, building.storeys_verified ? "Storeys" : "Storeys (unverified)", storeysText(building));
  const groups = Array.isArray(building.ocs) ? building.ocs : null;
  if (groups && groups.length) {
    const lotLine = groups
      .map((item) => {
        const label = item.oc || "Lots";
        const value = item.lots != null ? String(item.lots) : "—";
        return label + " " + value;
      })
      .join(" · ");
    addFact(list, "Lots", lotLine);
    if (groups.length > 1) {
      const total = buildingLotTotal(building);
      addFact(list, "Total lots", total ? String(total) : "—");
    }
    const withBudget = groups.filter((item) => item.budget);
    if (withBudget.length) {
      withBudget.forEach((item) => {
        addFact(
          list,
          item.oc ? item.oc + " budget" : "Annual budget",
          formatBudget(item.budget)
        );
      });
    } else {
      addFact(list, "Annual budget", "—");
    }
    return;
  }
  addFact(list, "Lots", building.lots != null ? String(building.lots) : "—");
  addFact(list, "Annual budget", formatBudget(building.budget));
}

function storeysText(building) {
  if (!building.storeys) {
    return "—";
  }
  const source = building.storeys_source ? " · " + building.storeys_source : "";
  return String(building.storeys) + source;
}

function fillStats(list) {
  const suburbs = new Set(list.map((item) => item.suburb));
  const townhouses = list.filter((item) => item.type === "townhouse").length;
  const apartments = list.filter((item) => item.type === "apartment").length;
  document.getElementById("stat-buildings").textContent = String(list.length);
  document.getElementById("stat-townhouses").textContent = String(townhouses);
  document.getElementById("stat-apartments").textContent = String(apartments);
  document.getElementById("stat-suburbs").textContent = String(suburbs.size);
  const lotsEl = document.getElementById("stat-lots");
  if (lotsEl) {
    const lots = list.reduce((sum, item) => sum + buildingLotTotal(item), 0);
    lotsEl.textContent = list.length ? String(lots) : "–";
  }
  const scaleNote = document.getElementById("scale-note");
  const lotsNote = document.getElementById("lots-note");
  const budgetNote = document.getElementById("budget-note");
  const emptyNote = document.getElementById("empty-note");
  const hasData = list.length > 0;
  if (scaleNote) {
    scaleNote.hidden = !hasData;
  }
  if (lotsNote) {
    lotsNote.hidden = !hasData;
  }
  if (budgetNote) {
    budgetNote.hidden = !hasData;
  }
  if (emptyNote) {
    emptyNote.hidden = hasData;
  }
}

function panelPadding() {
  const panel = document.getElementById("model-panel");
  const sidebar = document.getElementById("sidebar");
  const narrow = window.matchMedia("(max-width: 900px)").matches;
  const panelOpen = panel && !panel.hidden;
  if (narrow) {
    return {
      top: 24,
      left: 24,
      right: 24,
      bottom: panelOpen ? Math.max(220, panel.offsetHeight * 0.55) : 48,
    };
  }
  return {
    top: 32,
    left: 32,
    right: panelOpen ? 380 : 48,
    bottom: 48,
  };
}

function frameAll(duration) {
  if (!buildings.length) {
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  buildings.forEach((item) => bounds.extend([item.lng, item.lat]));
  const camera = map.cameraForBounds(bounds, {
    padding: panelPadding(),
    maxZoom: 11.3,
  });
  if (!camera) {
    map.easeTo({
      center: [144.99, -37.84],
      zoom: 10,
      bearing: -22,
      pitch: 48,
      duration: duration,
      essential: true,
    });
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
  closeModel();
  frameAll(1400);
}

function findBuilding(id) {
  return buildings.find((item) => item.id === id);
}

function filteredBuildings() {
  const query = searchText.trim().toLowerCase();
  return buildings.filter((item) => {
    if (typeFilter !== "all" && item.type !== typeFilter) {
      return false;
    }
    if (!query) {
      return true;
    }
    return (
      item.name.toLowerCase().includes(query) ||
      displayName(item).toLowerCase().includes(query) ||
      item.suburb.toLowerCase().includes(query)
    );
  });
}

function renderList() {
  const listEl = document.getElementById("building-list");
  const countEl = document.getElementById("list-count");
  const rows = filteredBuildings().slice().sort((a, b) => {
    return a.name.localeCompare(b.name) || a.suburb.localeCompare(b.suburb);
  });
  listEl.innerHTML = rows
    .map((item) => {
      const on = item.id === selectedId ? " is-on" : "";
      return (
        "<li><button type=\"button\" data-id=\"" +
        escapeHtml(item.id) +
        "\" class=\"" +
        on.trim() +
        "\"><span class=\"item-name\">" +
        escapeHtml(displayName(item)) +
        "</span><span class=\"item-sub\">" +
        escapeHtml(item.suburb) +
        "</span><span class=\"item-kind\">" +
        escapeHtml(typeLabel(item.type)) +
        "</span></button></li>"
      );
    })
    .join("");
  countEl.textContent =
    rows.length === buildings.length
      ? rows.length + " buildings"
      : rows.length + " of " + buildings.length;
}

function setFocusSource() {
  const features = [];
  const hoverItem = hoverId && hoverId !== selectedId ? findBuilding(hoverId) : null;
  const selectedItem = selectedId ? findBuilding(selectedId) : null;
  if (hoverItem) {
    features.push({
      type: "Feature",
      properties: { role: "hover" },
      geometry: { type: "Point", coordinates: [hoverItem.lng, hoverItem.lat] },
    });
  }
  if (selectedItem) {
    features.push({
      type: "Feature",
      properties: { role: "selected" },
      geometry: { type: "Point", coordinates: [selectedItem.lng, selectedItem.lat] },
    });
  }
  const source = map.getSource("oc-focus");
  if (source) {
    source.setData({ type: "FeatureCollection", features });
  }
}

function openModel(building) {
  const panel = document.getElementById("model-panel");
  document.getElementById("model-title").textContent = displayName(building);
  document.getElementById("model-suburb").textContent = building.suburb;
  document.getElementById("model-type").textContent = typeLabel(building.type);
  fillModelFacts(building);
  panel.hidden = false;
  document.body.classList.add("model-open");
  showBuildingModel(building, document.getElementById("model-stage"));
  requestAnimationFrame(() => resizeBuildingModel());
}

function closeModel() {
  const panel = document.getElementById("model-panel");
  if (panel) {
    panel.hidden = true;
  }
  document.body.classList.remove("model-open");
  hideBuildingModel();
  selectedId = "";
  setFocusSource();
  renderList();
}

function flyToBuilding(building) {
  stopRotate();
  map.flyTo({
    center: [building.lng, building.lat],
    zoom: 16.4,
    pitch: 58,
    bearing: map.getBearing(),
    duration: 1100,
    essential: true,
    padding: panelPadding(),
  });
}

function selectBuilding(building, options) {
  if (!building) {
    return;
  }
  const settings = options || {};
  selectedId = building.id;
  hoverId = "";
  setFocusSource();
  renderList();
  const row = document.querySelector('#building-list button[data-id="' + building.id + '"]');
  if (row && typeof row.scrollIntoView === "function") {
    row.scrollIntoView({ block: "nearest" });
  }
  openModel(building);
  if (window.matchMedia("(max-width: 900px)").matches) {
    setListOpen(false);
  }
  if (settings.fly !== false) {
    flyToBuilding(building);
  }
}

function setListOpen(open) {
  document.body.classList.toggle("list-open", open);
  const toggle = document.getElementById("list-toggle");
  if (toggle) {
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.textContent = open ? "Close list" : "List";
  }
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

function bindMapInteraction() {
  map.on("click", "oc-sites", (event) => {
    const building = findBuilding(event.features[0].properties.id);
    if (building) {
      selectBuilding(building);
    }
  });
  map.on("click", "oc-points", (event) => {
    const building = findBuilding(event.features[0].properties.id);
    if (building) {
      selectBuilding(building);
    }
  });
  map.on("mousemove", (event) => {
    const hits = map.queryRenderedFeatures(event.point, {
      layers: ["oc-points", "oc-sites"],
    });
    const nextId = hits.length ? hits[0].properties.id : "";
    if (nextId !== hoverId) {
      hoverId = nextId;
      setFocusSource();
    }
  });
  map.on("mouseleave", "oc-points", () => {
    hoverId = "";
    setFocusSource();
  });
  map.on("mouseleave", "oc-sites", () => {
    hoverId = "";
    setFocusSource();
  });
}

function bindUi() {
  document.getElementById("show-all").addEventListener("click", showAll);
  document.getElementById("model-close").addEventListener("click", closeModel);
  document.getElementById("list-toggle").addEventListener("click", () => {
    setListOpen(!document.body.classList.contains("list-open"));
  });
  document.getElementById("building-search").addEventListener("input", (event) => {
    searchText = event.target.value;
    renderList();
  });
  document.querySelectorAll(".filter").forEach((button) => {
    button.addEventListener("click", () => {
      typeFilter = button.getAttribute("data-filter") || "all";
      document.querySelectorAll(".filter").forEach((item) => {
        item.classList.toggle("is-on", item === button);
      });
      renderList();
    });
  });
  document.getElementById("building-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-id]");
    if (!button) {
      return;
    }
    const building = findBuilding(button.getAttribute("data-id"));
    selectBuilding(building);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!document.getElementById("model-panel").hidden) {
        closeModel();
      } else {
        setListOpen(false);
      }
    }
  });
  window.addEventListener("resize", () => {
    if (!document.getElementById("model-panel").hidden) {
      resizeBuildingModel();
    }
  });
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
      renderList();
      bindUi();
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
      map.addSource("oc-focus", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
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
      map.addLayer({
        id: "oc-hover-ring",
        type: "circle",
        source: "oc-focus",
        filter: ["==", ["get", "role"], "hover"],
        paint: {
          "circle-radius": 10,
          "circle-color": "rgba(196, 92, 38, 0.18)",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#fff8f0",
        },
      });
      map.addLayer({
        id: "oc-selected-ring",
        type: "circle",
        source: "oc-focus",
        filter: ["==", ["get", "role"], "selected"],
        paint: {
          "circle-radius": 12,
          "circle-color": "rgba(196, 92, 38, 0.28)",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#c45c26",
        },
      });
      bindMapInteraction();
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

window.ocSelectBuilding = function (id) {
  selectBuilding(findBuilding(id));
};
window.ocCloseModel = closeModel;
window.ocShowAll = showAll;
