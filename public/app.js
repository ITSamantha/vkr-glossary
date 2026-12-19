const $ = selector => document.querySelector(selector);
const el = (tag, text, parent) => {
  const item = document.createElement(tag);
  item.textContent = text;
  parent.append(item);
  return item;
};
async function get(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(path);
  return response.json();
}

async function start() {
  const [terms, graph] = await Promise.all([get('/api/terms'), get('/api/graph')]);
  const byId = new Map(terms.map(t => [t.id, t]));
  $('h1').textContent = graph.topic;
  const search = $('input');
  const nav = $('nav');
  const branches = $('#branches');
  const hub = $('#hub');
  let current;

  function list() {
    nav.replaceChildren();
    const q = search.value.toLowerCase().trim();
    let count = 0;
    for (const [key, title] of Object.entries(graph.categories)) {
      const group = terms.filter(t => t.category === key &&
        [t.term, t.id, ...(t.aliases || []), title].some(s => s.toLowerCase().includes(q)));
      if (!group.length) continue;
      el('h3', title, nav);
      for (const term of group) {
        const a = el('a', term.term, nav);
        a.href = '#' + term.id;
        if (term === current) a.setAttribute('aria-current', 'page');
        count++;
      }
    }
    $('#count').textContent = count;
    if (!count) el('p', 'Совпадений нет. Измените запрос.', nav);
  }

  function draw() {
    const svg = $('svg');
    svg.innerHTML = '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z" fill="#32685e"/></marker></defs>';
    const x = hub.offsetLeft + hub.offsetWidth;
    const items = [...branches.children];
    items.forEach((a, i) => {
      const y = hub.offsetTop + hub.offsetHeight / 2 + (i - (items.length - 1)/2) * Math.min(10, (hub.offsetHeight - 16)/items.length);
      const end = a.offsetLeft;
      const bottom = a.offsetTop + a.offsetHeight / 2;
      const mid = (x + end)/2;
      const line = document.createElementNS(svg.namespaceURI, 'path');
      line.setAttribute('d', 'M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+bottom+' '+end+' '+bottom);
      line.setAttribute(a.dataset.incoming === 'true' ? 'marker-start' : 'marker-end', 'url(#arrow)');
      svg.append(line);
    });
  }

  function show() {
    current = byId.get(location.hash.slice(1)) || terms[0];
    list();
    const active = $('[aria-current]');
    if (active && !search.value) nav.scrollTop = Math.max(0, active.offsetTop - nav.clientHeight/2);
    hub.textContent = current.term;
    branches.replaceChildren();
    for (const edge of graph.edges) {
      const incoming = edge.to === current.id;
      if (!incoming && edge.from !== current.id) continue;
      const other = byId.get(incoming ? edge.from : edge.to);
      const a = el('a', '', branches);
      a.href = '#' + other.id;
      a.dataset.incoming = incoming;
      a.setAttribute('aria-label', [byId.get(edge.from).term, edge.label, byId.get(edge.to).term].join(' — '));
      el('small', (incoming ? '← ' : '→ ') + edge.label, a);
      el('b', other.term, a);
    }
    draw();
    $('#canvas').scrollTop = 0;
    const card = $('article');
    card.replaceChildren();
    el('small', graph.categories[current.category], card);
    el('h2', current.term, card);
    el('p', current.definition, card);
    el('h3', 'Источники', card);
    for (const source of current.sources) {
      const link = el('a', source.title + ' ↗', card);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    el('h3', 'Web API', card);
    el('a', '/' + current.id, card).href = '/' + current.id;
    el('a', 'Данные в JSON', card).href = '/api/terms/' + current.id;
    card.scrollTop = 0;
  }
  search.oninput = list;
  search.onkeydown = e => {
    if (e.key === 'Enter') nav.querySelector('a')?.click();
  };
  window.onhashchange = () => {
    show();
    if (matchMedia('(max-width: 900px)').matches) $('section').scrollIntoView();
  };
  new ResizeObserver(draw).observe($('#map'));
  show();
}
start().catch(() => {
  $('main').textContent = 'Не удалось загрузить глоссарий. Обновите страницу.';
});
