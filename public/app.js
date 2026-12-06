const COLORS = {
  framework: '#1f6b4a',
  runtime: '#234e86',
  'driver-async': '#0f766e',
  'driver-sync': '#9a3e2f',
  architecture: '#5b4b8a',
  metric: '#8a5a12',
  method: '#3f5d4a',
};

const svg = document.getElementById('map');
const listEl = document.getElementById('list');
const card = document.getElementById('card');
const q = document.getElementById('q');

let graph = null;
let terms = new Map();
let nodes = [];
let edges = [];
let selected = null;
let drag = null;

function el(name, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
}

function size() {
  const r = svg.getBoundingClientRect();
  return { w: r.width || 800, h: r.height || 640 };
}

async function boot() {
  const [g, t] = await Promise.all([
    fetch('/api/graph').then((r) => r.json()),
    fetch('/api/terms').then((r) => r.json()),
  ]);
  graph = g;
  terms = new Map(t.map((item) => [item.id, item]));
  document.getElementById('topic').textContent = g.topic;
  const legend = document.getElementById('legend');
  for (const [id, title] of Object.entries(g.categories)) {
    const span = document.createElement('span');
    const dot = document.createElement('i');
    dot.className = 'swatch';
    dot.style.background = COLORS[id];
    span.append(dot, document.createTextNode(title));
    legend.append(span);
  }
  layout(g);
  renderList('');
  draw();
  requestAnimationFrame(tick);
}

function layout(g) {
  const { w, h } = size();
  const cats = Object.keys(g.categories);
  const anchors = {};
  cats.forEach((cat, i) => {
    const a = (-Math.PI / 2) + (i / cats.length) * Math.PI * 2;
    anchors[cat] = { x: w / 2 + Math.cos(a) * Math.min(w, h) * 0.28, y: h / 2 + Math.sin(a) * Math.min(w, h) * 0.28 };
  });
  nodes = g.nodes.map((n, i) => {
    const anchor = anchors[n.category];
    const j = (i % 5) - 2;
    return {
      ...n,
      x: anchor.x + j * 18,
      y: anchor.y + ((i % 3) - 1) * 16,
      vx: 0,
      vy: 0,
      anchor,
    };
  });
  const index = new Map(nodes.map((n) => [n.id, n]));
  edges = g.edges.map((e) => ({ ...e, a: index.get(e.from), b: index.get(e.to) })).filter((e) => e.a && e.b);
}

function tick() {
  const { w, h } = size();
  for (let step = 0; step < 2; step += 1) {
    for (const n of nodes) {
      if (n === drag) continue;
      n.vx += (n.anchor.x - n.x) * 0.008;
      n.vy += (n.anchor.y - n.y) * 0.008;
      n.vx += (w / 2 - n.x) * 0.0004;
      n.vy += (h / 2 - n.y) * 0.0004;
    }
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        let dx = nodes[j].x - nodes[i].x;
        let dy = nodes[j].y - nodes[i].y;
        let d2 = dx * dx + dy * dy || 0.01;
        if (d2 < 14000) {
          const f = 420 / d2;
          dx *= f;
          dy *= f;
          nodes[i].vx -= dx;
          nodes[i].vy -= dy;
          nodes[j].vx += dx;
          nodes[j].vy += dy;
        }
      }
    }
    for (const e of edges) {
      const dx = e.b.x - e.a.x;
      const dy = e.b.y - e.a.y;
      e.a.vx += dx * 0.0015;
      e.a.vy += dy * 0.0015;
      e.b.vx -= dx * 0.0015;
      e.b.vy -= dy * 0.0015;
    }
    for (const n of nodes) {
      if (n === drag) continue;
      n.vx *= 0.78;
      n.vy *= 0.78;
      n.x = Math.max(70, Math.min(w - 70, n.x + n.vx));
      n.y = Math.max(36, Math.min(h - 28, n.y + n.vy));
    }
  }
  draw();
  requestAnimationFrame(tick);
}

function draw() {
  const ns = 'http://www.w3.org/2000/svg';
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  for (const e of edges) {
    svg.appendChild(el('line', {
      x1: e.a.x, y1: e.a.y, x2: e.b.x, y2: e.b.y, class: 'edge',
    }));
    if (selected && (e.from === selected || e.to === selected)) {
      svg.appendChild(el('text', {
        x: (e.a.x + e.b.x) / 2,
        y: (e.a.y + e.b.y) / 2,
        class: 'edge-label',
        'text-anchor': 'middle',
      }, e.label));
    }
  }
  for (const n of nodes) {
    const g = document.createElementNS(ns, 'g');
    g.dataset.id = n.id;
    g.appendChild(el('circle', {
      cx: n.x, cy: n.y, r: n.id === selected ? 13 : 8,
      fill: COLORS[n.category] || '#333',
      stroke: n.id === selected ? '#1b1914' : '#fffdf8',
      'stroke-width': n.id === selected ? 2 : 1.5,
    }));
    g.appendChild(el('text', {
      x: n.x + 12,
      y: n.y + 4,
      class: 'node-label',
    }, n.term));
    svg.appendChild(g);
  }
}

function renderList(filter) {
  const needle = filter.trim().toLowerCase();
  listEl.replaceChildren();
  const groups = new Map();
  for (const term of terms.values()) {
    const blob = (term.term + ' ' + term.definition + ' ' + term.id).toLowerCase();
    if (needle && !blob.includes(needle)) continue;
    if (!groups.has(term.category)) groups.set(term.category, []);
    groups.get(term.category).push(term);
  }
  for (const [cat, items] of groups) {
    const title = document.createElement('div');
    title.className = 'group-title';
    title.textContent = graph.categories[cat] || cat;
    listEl.append(title);
    for (const term of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'term-btn' + (term.id === selected ? ' active' : '');
      btn.innerHTML = term.term + '<small>' + term.id.toLowerCase() + '</small>';
      btn.addEventListener('click', () => openTerm(term.id));
      listEl.append(btn);
    }
  }
}

function related(id) {
  return graph.edges
    .filter((e) => e.from === id || e.to === id)
    .map((e) => {
      const other = e.from === id ? e.to : e.from;
      const direction = e.from === id ? e.label : e.label;
      return { other, label: direction, outbound: e.from === id };
    });
}

function openTerm(id) {
  const term = terms.get(id);
  if (!term) return;
  selected = id;
  card.hidden = false;
  document.getElementById('card-cat').textContent = graph.categories[term.category] || term.category;
  document.getElementById('card-cat').style.color = COLORS[term.category];
  document.getElementById('card-title').textContent = term.term;
  document.getElementById('card-def').textContent = term.definition;
  const rels = document.getElementById('card-rels');
  rels.replaceChildren();
  for (const rel of related(id)) {
    const li = document.createElement('li');
    const other = terms.get(rel.other);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = other ? other.term : rel.other;
    btn.addEventListener('click', () => openTerm(rel.other));
    li.append(rel.outbound ? rel.label + ' ' : 'связан: ', btn);
    rels.append(li);
  }
  const sources = document.getElementById('card-sources');
  sources.replaceChildren();
  for (const source of term.sources) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = source.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = source.title;
    li.append(a);
    sources.append(li);
  }
  const api = document.getElementById('card-api');
  api.href = '/' + encodeURIComponent(term.id);
  api.textContent = '/' + term.id;
  renderList(q.value);
}

svg.addEventListener('pointerdown', (event) => {
  const g = event.target.closest('g');
  if (!g) return;
  drag = nodes.find((n) => n.id === g.dataset.id);
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const rect = svg.getBoundingClientRect();
  drag.x = event.clientX - rect.left;
  drag.y = event.clientY - rect.top;
});
svg.addEventListener('pointerup', (event) => {
  const g = event.target.closest('g');
  if (g && drag && g.dataset.id === drag.id) openTerm(drag.id);
  drag = null;
});

q.addEventListener('input', () => renderList(q.value));
document.getElementById('close').addEventListener('click', () => {
  card.hidden = true;
  selected = null;
  renderList(q.value);
});
window.addEventListener('resize', () => { if (graph) layout(graph); });

boot();
