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
let branches = [];
let selected = null;
let laneX = 0;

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

function wrapWords(text, limit) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (line && next.length > limit) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function layout(g) {
  const cats = Object.keys(g.categories);
  const byCat = new Map();
  for (const n of g.nodes) {
    if (!byCat.has(n.category)) byCat.set(n.category, []);
    byCat.get(n.category).push(n);
  }
  const row = 30;
  const gap = 18;
  let y = 28;
  const blocks = cats.map((cat) => {
    const items = byCat.get(cat) || [];
    const block = { cat, items, y, h: Math.max(items.length, 1) * row };
    y += block.h + gap;
    return block;
  });
  const catLabel = Math.max(...cats.map((cat) => textWidth(g.categories[cat] || cat)));
  const rootLines = wrapWords(g.topic, 28);
  const rootLabel = Math.max(...rootLines.map((line) => textWidth(line)));
  const rootX = 16;
  const catX = rootX + 28 + rootLabel + 48;
  const termX = catX + catLabel + 64;
  nodes = [{
    id: 'ROOT',
    term: g.topic,
    lines: rootLines,
    kind: 'root',
    category: 'framework',
    x: rootX,
    y: Math.max(40, y / 2),
    labelW: rootLabel,
  }];
  branches = [];
  for (const block of blocks) {
    const catId = 'cat:' + block.cat;
    nodes.push({
      id: catId,
      term: g.categories[block.cat] || block.cat,
      kind: 'category',
      category: block.cat,
      x: catX,
      y: block.y + block.h / 2 - 8,
      labelW: textWidth(g.categories[block.cat] || block.cat),
    });
    branches.push({ from: 'ROOT', to: catId, category: block.cat });
    block.items.forEach((n, i) => {
      nodes.push({
        ...n,
        kind: 'term',
        x: termX,
        y: block.y + i * row + 8,
        labelW: textWidth(n.term),
      });
      branches.push({ from: catId, to: n.id, category: block.cat });
    });
  }
  const index = new Map(nodes.map((n) => [n.id, n]));
  branches.forEach((b) => {
    b.a = index.get(b.from);
    b.b = index.get(b.to);
  });
  edges = g.edges.map((e) => ({ ...e, a: index.get(e.from), b: index.get(e.to) })).filter((e) => e.a && e.b);
  const widest = Math.max(...nodes.filter((n) => n.kind === 'term').map((n) => textWidth(n.term)), 80);
  laneX = termX + 16 + widest;
  svg.setAttribute('width', String(laneX + 280));
  svg.setAttribute('height', String(Math.max(y + 12, size().h)));
}

function curve(a, b) {
  const x1 = a.x + 16 + (a.labelW || 0);
  const x2 = b.x - 10;
  const c1 = x1 + Math.max(36, (x2 - x1) * 0.45);
  const c2 = x2 - Math.max(36, (x2 - x1) * 0.45);
  return 'M ' + x1 + ' ' + a.y + ' C ' + c1 + ' ' + a.y + ', ' + c2 + ' ' + b.y + ', ' + x2 + ' ' + b.y;
}

function draw() {
  const ns = 'http://www.w3.org/2000/svg';
  const needle = q.value.trim().toLowerCase();
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const relatedIds = new Set();
  if (selected) {
    relatedIds.add(selected);
    for (const e of edges) {
      if (e.from === selected) relatedIds.add(e.to);
      if (e.to === selected) relatedIds.add(e.from);
    }
  }
  for (const b of branches) {
    svg.appendChild(el('path', {
      d: curve(b.a, b.b),
      class: 'branch',
      stroke: COLORS[b.category] || '#bbb',
    }));
  }
  if (selected) {
    const defs = document.createElementNS(ns, 'defs');
    const marker = document.createElementNS(ns, 'marker');
    marker.setAttribute('id', 'arrow');
    marker.setAttribute('viewBox', '0 0 10 10');
    marker.setAttribute('refX', '9');
    marker.setAttribute('refY', '5');
    marker.setAttribute('markerWidth', '6');
    marker.setAttribute('markerHeight', '6');
    marker.setAttribute('orient', 'auto');
    marker.appendChild(el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: '#222' }));
    defs.appendChild(marker);
    svg.appendChild(defs);
    const rels = edges
      .filter((e) => e.from === selected || e.to === selected)
      .sort((p, q) => Math.abs(p.a.y - p.b.y) - Math.abs(q.a.y - q.b.y));
    rels.forEach((e, i) => {
      const x1 = e.a.x + 16 + (e.a.labelW || 0);
      const x2 = e.b.x + 16 + (e.b.labelW || 0);
      const top = Math.min(e.a.y, e.b.y);
      const bot = Math.max(e.a.y, e.b.y);
      let gutter = Math.max(x1, x2);
      for (const n of nodes) {
        if (n.kind !== 'term' || n.y < top - 1 || n.y > bot + 1) continue;
        gutter = Math.max(gutter, n.x + 16 + (n.labelW || 0));
      }
      const span = Math.abs(e.b.y - e.a.y);
      const bulge = Math.min(88, Math.max(40, span * 0.2)) + i * 10;
      const right = gutter + bulge;
      const tip = x2 + 12;
      const approach = Math.max(gutter, tip + 28);
      const d = 'M ' + x1 + ' ' + e.a.y
        + ' L ' + gutter + ' ' + e.a.y
        + ' C ' + right + ' ' + e.a.y + ', ' + right + ' ' + e.b.y + ', ' + approach + ' ' + e.b.y
        + ' L ' + tip + ' ' + e.b.y;
      svg.appendChild(el('path', { d, class: 'rel', 'marker-end': 'url(#arrow)' }));
      const label = el('text', {
        x: x2,
        y: e.b.y - 7,
        class: 'edge-label',
      }, e.label);
      svg.appendChild(label);
      const box = label.getBBox();
      svg.insertBefore(el('rect', {
        x: box.x - 3,
        y: box.y - 1,
        width: box.width + 6,
        height: box.height + 2,
        fill: '#fff',
      }), label);
    });
  }
  for (const n of nodes) {
    const term = terms.get(n.id);
    const blob = term ? (term.term + ' ' + term.definition + ' ' + term.id).toLowerCase() : n.term.toLowerCase();
    const faded = needle && n.kind === 'term' && !blob.includes(needle);
    const g = document.createElementNS(ns, 'g');
    g.dataset.id = n.id;
    if (faded) g.setAttribute('opacity', '0.28');
    const hot = n.id === selected || relatedIds.has(n.id);
    g.appendChild(el('circle', {
      cx: n.x,
      cy: n.y,
      r: n.kind === 'root' ? 7 : (hot && n.kind === 'term' ? 6 : 4.5),
      fill: n.kind === 'root' ? '#222' : (COLORS[n.category] || '#333'),
    }));
    const label = el('text', {
      x: n.x + 12,
      y: n.lines ? n.y - ((n.lines.length - 1) * 15) / 2 + 4 : n.y + 4,
      class: n.kind === 'term' ? 'node-label' : 'column-title',
      fill: n.kind === 'root' ? '#222' : (n.kind === 'term' ? '#222' : (COLORS[n.category] || '#222')),
    }, n.lines ? '' : n.term);
    if (n.lines) {
      n.lines.forEach((line, i) => {
        const span = document.createElementNS(ns, 'tspan');
        span.setAttribute('x', String(n.x + 12));
        span.setAttribute('dy', i === 0 ? '0' : '15');
        span.textContent = line;
        label.appendChild(span);
      });
    }
    g.appendChild(label);
    const box = label.getBBox();
    g.insertBefore(el('rect', {
      x: box.x - 2,
      y: box.y - 1,
      width: box.width + 4,
      height: box.height + 2,
      fill: '#fff',
    }), label);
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
  const node = nodes.find((n) => n.id === id);
  const wrap = document.querySelector('.map-wrap');
  if (node && wrap) {
    const target = node.x + 16 + (node.labelW || 0) + 90 - wrap.clientWidth * 0.55;
    wrap.scrollLeft = Math.max(0, target);
  }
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

svg.addEventListener('click', (event) => {
  const g = event.target.closest('g');
  if (!g) return;
  openTerm(g.dataset.id);
});

q.addEventListener('input', () => {
  renderList(q.value);
  draw();
});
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
