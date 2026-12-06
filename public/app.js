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
let columns = [];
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
}

function textWidth(text) {
  const probe = el('text', { class: 'node-label' }, text);
  svg.appendChild(probe);
  const width = probe.getBBox().width;
  probe.remove();
  return width;
}

function layout(g) {
  const cats = Object.keys(g.categories);
  const byCat = new Map();
  for (const n of g.nodes) {
    if (!byCat.has(n.category)) byCat.set(n.category, []);
    byCat.get(n.category).push(n);
  }
  const rowH = 30;
  nodes = [];
  columns = [];
  let x = 16;
  let bottom = 80;
  for (const cat of cats) {
    const items = byCat.get(cat) || [];
    const title = g.categories[cat] || cat;
    let colW = textWidth(title);
    for (const n of items) colW = Math.max(colW, textWidth(n.term));
    colW += 36;
    columns.push({ title, x, color: COLORS[cat] || '#333' });
    items.forEach((n, i) => {
      nodes.push({ ...n, x: x + 8, y: 46 + i * rowH });
    });
    bottom = Math.max(bottom, 46 + items.length * rowH + 20);
    x += colW;
  }
  const index = new Map(nodes.map((n) => [n.id, n]));
  edges = g.edges.map((e) => ({ ...e, a: index.get(e.from), b: index.get(e.to) })).filter((e) => e.a && e.b);
  svg.setAttribute('width', String(x + 12));
  svg.setAttribute('height', String(Math.max(bottom, size().h)));
}

function draw() {
  const ns = 'http://www.w3.org/2000/svg';
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  for (const column of columns) {
    svg.appendChild(el('text', {
      x: column.x,
      y: 22,
      class: 'column-title',
      fill: column.color,
    }, column.title));
  }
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
    const label = el('text', {
      x: n.x + 14,
      y: n.y + 4,
      class: 'node-label',
    }, n.term);
    g.appendChild(label);
    const box = label.getBBox();
    const bg = el('rect', {
      x: box.x - 3,
      y: box.y - 1,
      width: box.width + 6,
      height: box.height + 2,
      fill: '#fff',
    });
    g.insertBefore(bg, label);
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
  draw();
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
  draw();
});
svg.addEventListener('pointerup', (event) => {
  const moved = drag;
  const g = event.target.closest('g');
  drag = null;
  if (g && moved && g.dataset.id === moved.id) openTerm(moved.id);
  else draw();
});

q.addEventListener('input', () => renderList(q.value));
document.getElementById('close').addEventListener('click', () => {
  card.hidden = true;
  selected = null;
  renderList(q.value);
  draw();
});
window.addEventListener('resize', () => {
  if (!graph) return;
  layout(graph);
  draw();
});

boot();
