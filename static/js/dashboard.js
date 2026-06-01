// ── State ─────────────────────────────────────────────────────
let map;
let circuits = [];
let selectedId = null;
let autoRefreshTimer = null;

let darkTileLayer;
let lightTileLayer;

let pathLayers = L.layerGroup();
let markerLayers = L.layerGroup();

let animHandle = null;
let packets = [];
let ripples = [];
let rippleFrameCounter = 0;

// ── Helpers ───────────────────────────────────────────────────
const flag = code => {
  if (!code || code === '??' || code.length !== 2) return '🌐';
  return [...code.toUpperCase()]
    .map(c => String.fromCodePoint(0x1F1E6 - 65 + c.charCodeAt(0)))
    .join('');
};

const getCurveCoords = (p0, p1, numPoints = 60) => {
  const [lat0, lng0] = p0;
  const [lat1, lng1] = p1;
  if (lat0 === lat1 && lng0 === lng1) return [p0, p1];

  const midLat = (lat0 + lat1) / 2;
  const midLng = (lng0 + lng1) / 2;
  const dLat = lat1 - lat0;
  const dLng = lng1 - lng0;

  const pLat = midLat - dLng * 0.12;
  const pLng = midLng + dLat * 0.12;

  const coords = [];
  for (let i = 0; i <= numPoints; i++) {
    const t = i / numPoints;
    const lat = (1 - t) ** 2 * lat0 + 2 * (1 - t) * t * pLat + t ** 2 * lat1;
    const lng = (1 - t) ** 2 * lng0 + 2 * (1 - t) * t * pLng + t ** 2 * lng1;
    coords.push([lat, lng]);
  }
  return coords;
};

// ── Map Init ──────────────────────────────────────────────────
function initMap() {
  map = L.map('map', {
    center: [25, 10],
    zoom: 2,
    minZoom: 1.5,
    maxZoom: 10,
    zoomControl: true,
    attributionControl: false,
    worldCopyJump: true,
  });

  darkTileLayer = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    { maxZoom: 19, subdomains: 'abcd' }
  );
  lightTileLayer = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    { maxZoom: 19, subdomains: 'abcd' }
  );

  darkTileLayer.addTo(map);
  pathLayers.addTo(map);
  markerLayers.addTo(map);
}

// ── Particle & Ripple Animation ───────────────────────────────
function stopAnimation() {
  if (animHandle) { cancelAnimationFrame(animHandle); animHandle = null; }
  packets.forEach(p => { try { p.marker.remove(); } catch (_) { } });
  packets = [];
  ripples.forEach(r => { try { r.marker.remove(); } catch (_) { } });
  ripples = [];
  rippleFrameCounter = 0;
}

function createPacketMarker(color, radius) {
  return L.circleMarker([0, 0], {
    radius,
    fillColor: color,
    fillOpacity: 1,
    color: '#FFFFFF',
    weight: 0.8,
    interactive: false,
  }).addTo(map);
}

function createRipple(latlng, color) {
  const r = L.circleMarker(latlng, {
    radius: 6,
    fillColor: 'transparent',
    color,
    weight: 1.5,
    opacity: 0.8,
    interactive: false,
  }).addTo(map);
  ripples.push({ marker: r, latlng, radius: 6, maxRadius: 26, speed: 0.35, color });
}

function startAnimation(hops) {
  stopAnimation();

  const validHops = hops.filter(h => h.latitude != null && h.longitude != null);
  if (validHops.length < 2) return;

  const roleColors = { guard: '#8B5CF6', middle: '#06B6D4', exit: '#10B981' };

  const segments = [];
  validHops.slice(0, -1).forEach((fromHop, i) => {
    const toHop = validHops[i + 1];
    const curve = getCurveCoords(
      [fromHop.latitude, fromHop.longitude],
      [toHop.latitude, toHop.longitude]
    );
    const color = roleColors[fromHop.role] || '#3B82F6';
    segments.push({ curve, color });
  });

  const numParticles = 7;
  segments.forEach(seg => {
    for (let j = 0; j < numParticles; j++) {
      const t0 = j / numParticles;
      const speed = 0.0022 + Math.random() * 0.0008;
      const size = 1.5 + Math.random() * 2.5;
      const baseOpacity = 0.5 + Math.random() * 0.5;
      packets.push({
        marker: createPacketMarker(seg.color, size),
        curve: seg.curve,
        t: t0,
        speed,
        baseOpacity,
      });
    }
  });

  const tick = () => {
    packets.forEach(p => {
      p.t = (p.t + p.speed) % 1;
      const floatIndex = p.t * (p.curve.length - 1);
      const idx0 = Math.floor(floatIndex);
      const idx1 = Math.min(idx0 + 1, p.curve.length - 1);
      const w = floatIndex - idx0;
      const pos = [
        p.curve[idx0][0] + (p.curve[idx1][0] - p.curve[idx0][0]) * w,
        p.curve[idx0][1] + (p.curve[idx1][1] - p.curve[idx0][1]) * w,
      ];
      p.marker.setLatLng(pos);
      const fade = p.t < 0.08 ? p.t / 0.08 : p.t > 0.92 ? (1 - p.t) / 0.08 : 1;
      p.marker.setStyle({ fillOpacity: Math.max(0, fade * p.baseOpacity) });
    });

    rippleFrameCounter++;
    if (rippleFrameCounter % 60 === 0) {
      validHops.forEach(h => {
        createRipple([h.latitude, h.longitude], roleColors[h.role] || '#3B82F6');
      });
    }

    for (let k = ripples.length - 1; k >= 0; k--) {
      const r = ripples[k];
      r.radius += r.speed;
      const pct = (r.maxRadius - r.radius) / (r.maxRadius - 6);
      r.marker.setRadius(r.radius);
      r.marker.setStyle({ opacity: Math.max(0, pct * 0.8) });
      if (r.radius >= r.maxRadius) { r.marker.remove(); ripples.splice(k, 1); }
    }

    animHandle = requestAnimationFrame(tick);
  };
  animHandle = requestAnimationFrame(tick);
}

// ── Map Drawing ───────────────────────────────────────────────
function drawMap() {
  pathLayers.clearLayers();
  markerLayers.clearLayers();
  stopAnimation();

  const selected = circuits.find(c => c.circuit_id === selectedId);

  circuits.forEach(c => {
    if (c.circuit_id === selectedId) return;
    const coords = c.hops.filter(h => h.latitude != null && h.longitude != null);
    if (coords.length < 2) return;
    coords.slice(0, -1).forEach((fromHop, i) => {
      const curve = getCurveCoords(
        [fromHop.latitude, fromHop.longitude],
        [coords[i + 1].latitude, coords[i + 1].longitude]
      );
      L.polyline(curve, { color: '#3B82F6', weight: 1, opacity: 0.08, interactive: false })
        .addTo(pathLayers);
    });
  });

  if (!selected) return;

  const validHops = selected.hops.filter(h => h.latitude != null && h.longitude != null);
  if (validHops.length < 2) {
    const el = document.getElementById('detailsBody');
    if (el) {
      el.innerHTML += `<div class="detail-empty" style="color:var(--amber,#f59e0b);margin-top:8px;">
        ⚠ No geolocation data available for this circuit's relays.
      </div>`;
    }
    return;
  }

  const roleColors = { guard: '#8B5CF6', middle: '#06B6D4', exit: '#10B981' };
  const allCurveCoords = [];

  validHops.slice(0, -1).forEach((fromHop, i) => {
    const toHop = validHops[i + 1];
    const curve = getCurveCoords(
      [fromHop.latitude, fromHop.longitude],
      [toHop.latitude, toHop.longitude]
    );
    const color = roleColors[fromHop.role] || '#3B82F6';

    L.polyline(curve, { color, weight: 6, opacity: 0.12, lineCap: 'round', interactive: false })
      .addTo(pathLayers);
    L.polyline(curve, { color, weight: 2, opacity: 0.85, lineCap: 'round', interactive: false })
      .addTo(pathLayers);

    curve.forEach(pt => allCurveCoords.push(pt));
  });

  validHops.forEach(h => {
    const color = roleColors[h.role] || '#3B82F6';
    const label = `<b>${h.role.toUpperCase()}</b>: ${h.nickname}<br>${flag(h.country_code)} ${h.country}`;

    L.circleMarker([h.latitude, h.longitude], {
      radius: 12, fillColor: color, fillOpacity: 0.12,
      color: color, weight: 0, interactive: false,
    }).addTo(markerLayers);

    L.circleMarker([h.latitude, h.longitude], {
      radius: 6, fillColor: color, fillOpacity: 1,
      color: '#FFFFFF', weight: 1.5,
    }).addTo(markerLayers).bindPopup(label);
  });

  // Force Leaflet to re-measure container pixels before painting bounds/animations
  map.invalidateSize({ animate: false });
  map.fitBounds(L.latLngBounds(allCurveCoords), { padding: [50, 50], maxZoom: 5, animate: true });

  startAnimation(selected.hops);
}

// ── Circuit List ──────────────────────────────────────────────
function renderCircuits() {
  const el = document.getElementById('circuitsList');
  const countEl = document.getElementById('circuitCount');

  if (countEl) countEl.textContent = circuits.length ? `(${circuits.length} active)` : '';

  if (!circuits.length) {
    el.innerHTML = `<div class="state-msg">No active circuits.</div>`;
    return;
  }

  el.innerHTML = circuits.map(c => {
    const isActive = c.circuit_id === selectedId;
    const exitHop = c.hops.find(h => h.role === 'exit');
    return `
      <div class="circuit-row ${isActive ? 'active' : ''}"
           onclick="selectCircuit('${c.circuit_id}')">
        <span class="circuit-row-id">#${c.circuit_id}</span>
        <div class="circuit-row-hops">
          <span class="hop-dot guard"></span>
          <span class="hop-dash"></span>
          <span class="hop-dot middle"></span>
          <span class="hop-dash"></span>
          <span class="hop-dot exit"></span>
        </div>
        <span class="circuit-exit-country">
          ${flag(exitHop?.country_code)} ${exitHop?.country_code || '??'}
        </span>
      </div>`;
  }).join('');
}

// ── Relay Details ─────────────────────────────────────────────
function getASDiversity(hops) {
  const asSet = new Set(hops.map(h => h.as_number).filter(a => a && a !== 'Unknown'));
  if (!hops.length) return 0;
  return Math.round((asSet.size / hops.length) * 100);
}

function renderDetails() {
  const el = document.getElementById('detailsBody');
  const selected = circuits.find(c => c.circuit_id === selectedId);
  const badge = document.getElementById('asDiversityBadge');

  if (!selected) {
    el.innerHTML = `<div class="detail-empty">Select a circuit to view node details.</div>`;
    if (badge) badge.style.display = 'none';
    const securityEmpty = document.getElementById('securityEmpty');
    const securityContent = document.getElementById('securityContent');
    if (securityEmpty) securityEmpty.style.display = 'flex';
    if (securityContent) securityContent.style.display = 'none';
    return;
  }

  const diversity = getASDiversity(selected.hops);
  const divClass = diversity <= 34 ? 'low' : diversity <= 67 ? 'medium' : 'high';
  const divLabel = diversity <= 34 ? 'Poor' : diversity <= 67 ? 'Moderate' : 'Excellent';

  if (badge) {
    badge.className = `diversity-badge ${divClass}`;
    badge.textContent = `AS Diversity: ${diversity}% (${divLabel})`;
    badge.style.display = 'inline-flex';
  }

  const securityEmpty = document.getElementById('securityEmpty');
  const securityContent = document.getElementById('securityContent');
  if (securityEmpty) securityEmpty.style.display = 'none';
  if (securityContent) {
    securityContent.style.display = 'flex';
    const scoreText = document.getElementById('asScoreText');
    const scoreLabel = document.getElementById('asScoreLabel');
    const circle = document.querySelector('.progress-ring__circle');

    if (scoreText) scoreText.textContent = `${diversity}%`;
    if (scoreLabel) {
      scoreLabel.textContent = divLabel;
      scoreLabel.className = `as-score-label ${divClass}`;
    }
    if (circle) {
      circle.setAttribute('class', `progress-ring__circle ${divClass}`);
      const radius = circle.r.baseVal.value;
      const circumference = 2 * Math.PI * radius;
      circle.style.strokeDasharray = `${circumference} ${circumference}`;
      circle.style.strokeDashoffset = circumference - (diversity / 100) * circumference;
    }
  }

  el.innerHTML = selected.hops.map(h => `
    <div class="relay-col">
      <div>
        <div class="relay-role-tag ${h.role}">${h.role.toUpperCase()}</div>
      </div>
      <div class="relay-nickname" title="${h.fingerprint}">${h.nickname}</div>
      <div class="kv-list">
        <div class="kv-row">
          <span class="kv-label">Country</span>
          <span class="kv-val">${flag(h.country_code)} ${h.country || 'Unknown'}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">Bandwidth</span>
          <span class="kv-val">${h.bandwidth}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">AS</span>
          <span class="kv-val mono" title="${h.as_name || ''}">${h.as_number}</span>
        </div>
        <div class="kv-row">
          <span class="kv-label">Fingerprint</span>
          <span class="kv-val mono">${h.fingerprint.slice(0, 14)}…</span>
        </div>
      </div>
    </div>
  `).join('');
}

// ── Select Circuit ────────────────────────────────────────────
function selectCircuit(id) {
  selectedId = id;
  renderCircuits();
  renderDetails();
  drawMap();
}

// ── Status Pill ───────────────────────────────────────────────
function setStatus(online) {
  document.getElementById('statusDot').className = 'status-dot ' + (online ? 'online' : 'offline');
  document.getElementById('statusText').textContent = online ? 'Connected' : 'Offline';
}

// ── Toast ─────────────────────────────────────────────────────
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// ── Reset UI ──────────────────────────────────────────────────
function resetUIToError() {
  setStatus(false);
}

// ── Load Circuits ─────────────────────────────────────────────
async function loadCircuits() {
  const circuitsListEl = document.getElementById('circuitsList');
  if (circuitsListEl) {
    circuitsListEl.innerHTML = `
      <div class="loading-state">
        <span class="spinning-icon">⟳</span>
        <span>Scanning Tor network routes…</span>
      </div>`;
  }

  try {
    const res = await fetch('/api/circuits');
    const data = await res.json();

    if (data.status === 'error') {
      if (circuitsListEl) {
        circuitsListEl.innerHTML = `<div class="err-msg">Failed to connect to Tor daemon. Check configuration.</div>`;
      }
      resetUIToError();
      return;
    }

    circuits = data.circuits || [];
    setStatus(true);

    if (!circuits.length) {
      if (circuitsListEl) {
        circuitsListEl.innerHTML = `<div class="state-msg">${data.message || 'No active circuits yet.'}</div>`;
      }
      return;
    }

    if (!circuits.find(c => c.circuit_id === selectedId)) {
      selectedId = circuits[0].circuit_id;
    }

    renderCircuits();
    renderDetails();
    drawMap();

  } catch (err) {
    console.error('loadCircuits error:', err);
    resetUIToError();
  }
}

// ── Theme Switcher ────────────────────────────────────────────
function initThemeSwitcher() {
  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    const body = document.body;
    if (body.classList.contains('dark-theme')) {
      body.classList.replace('dark-theme', 'light-theme');
      document.getElementById('themeToggleBtn').textContent = '☀️';
      map.removeLayer(darkTileLayer);
      lightTileLayer.addTo(map);
    } else {
      body.classList.replace('light-theme', 'dark-theme');
      document.getElementById('themeToggleBtn').textContent = '🌙';
      map.removeLayer(lightTileLayer);
      darkTileLayer.addTo(map);
    }
  });
}

// ── Auto Refresh ──────────────────────────────────────────────
function startAutoRefresh() {
  clearInterval(autoRefreshTimer);
  autoRefreshTimer = setInterval(loadCircuits, 30_000);
}

// ── Boot ──────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  initMap();
  initThemeSwitcher();

  document.getElementById('newIdBtn').addEventListener('click', async () => {
    const btn = document.getElementById('newIdBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Switching…';
    try {
      const res = await fetch('/api/newnym', { method: 'POST' });
      const data = await res.json();
      if (data.status === 'ok') {
        toast('✅ New identity requested — refreshing in 3s');
        clearInterval(autoRefreshTimer);
        setTimeout(() => {
          loadCircuits();
          startAutoRefresh();
        }, 3000);
      } else {
        toast('❌ ' + (data.error || 'Unknown error'));
      }
    } catch {
      toast('❌ Could not reach server');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '🔄 New Identity';
    }
  });

  loadCircuits();
  startAutoRefresh();
});