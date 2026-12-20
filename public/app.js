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
  const back = $('#back');
  const svg = $('#map svg');
  const footer = $('footer');
  const collapsed = new Set();
  let current;

  function list() {
    nav.replaceChildren();
    const q = search.value.toLowerCase().trim();
    let count = 0;
    for (const [key, title] of Object.entries(graph.categories)) {
      const group = terms.filter(t => t.category === key &&
        [t.term, t.id, ...(t.aliases || []), title].some(s => s.toLowerCase().includes(q)));
      if (!group.length) continue;
      const details = el('details', '', nav);
      details.open = Boolean(q) || !collapsed.has(key);
      const summary = el('summary', title, details);
      summary.onclick = () => {
        if (!q) details.open ? collapsed.add(key) : collapsed.delete(key);
      };
      for (const term of group) {
        const a = el('a', term.term, details);
        a.href = '#' + term.id;
        if (term === current) a.setAttribute('aria-current', 'page');
        count++;
      }
    }
    $('#count').textContent = count;
    if (!count) el('p', 'Совпадений нет. Измените запрос.', nav);
  }

  function draw() {
    svg.innerHTML = '<defs><marker id="arrow" markerWidth="8" markerHeight="10" refX="7" refY="5" orient="auto-start-reverse"><path d="M1 1L7 5L1 9" fill="none" stroke="#756044" stroke-width="1.4"/></marker></defs>';
    const x = hub.offsetLeft + hub.offsetWidth + 2;
    const items = [...branches.children];
    items.forEach((a, i) => {
      const y = hub.offsetTop + hub.offsetHeight / 2 + (i - (items.length - 1)/2) * Math.min(12, (hub.offsetHeight - 14)/items.length);
      const end = a.offsetLeft;
      const bottom = a.offsetTop + a.offsetHeight / 2;
      const mid = (x + end)/2;
      const line = document.createElementNS(svg.namespaceURI, 'path');
      line.classList.toggle('highlight', a.classList.contains('highlight'));
      line.setAttribute('d', `M${x} ${y} C${mid} ${y} ${mid} ${bottom} ${end} ${bottom}`);
      line.setAttribute(a.dataset.incoming === 'true' ? 'marker-start' : 'marker-end', 'url(#arrow)');
      svg.append(line);
    });
  }

  function preview(a) {
    for (const item of branches.children) item.classList.toggle('highlight', item === a);
    [...svg.querySelectorAll(':scope > path')].forEach((line, i) =>
      line.classList.toggle('highlight', branches.children[i] === a));
    footer.textContent = a ? a.getAttribute('aria-label') : 'Выберите соседний термин, чтобы увидеть его связи.';
  }

  function show() {
    current = byId.get(location.hash.slice(1)) || terms[0];
    back.hidden = !history.state?.glossary;
    document.title = current.term + ' · Глоссарий ВКР';
    collapsed.delete(current.category);
    list();
    const active = $('[aria-current]');
    if (active && !search.value) {
      if (active.offsetTop < nav.scrollTop || active.offsetTop + active.offsetHeight > nav.scrollTop + nav.clientHeight)
        nav.scrollTop = Math.max(0, active.closest('details').offsetTop);
      if (active.offsetTop + active.offsetHeight > nav.scrollTop + nav.clientHeight)
        nav.scrollTop = active.offsetTop + active.offsetHeight - nav.clientHeight;
    }
    hub.textContent = current.term;
    branches.replaceChildren();
    const edges = graph.edges.filter(e => e.to === current.id || e.from === current.id);
    // Keep the two reading directions together.
    edges.sort((a, b) => Number(a.to === current.id) - Number(b.to === current.id));
    for (const edge of edges) {
      const incoming = edge.to === current.id;
      const other = byId.get(incoming ? edge.from : edge.to);
      const a = el('a', '', branches);
      a.href = '#' + other.id;
      a.dataset.incoming = incoming;
      a.setAttribute('aria-label', [byId.get(edge.from).term, edge.label, byId.get(edge.to).term].join(' — '));
      el('small', edge.label, a);
      el('b', other.term, a);
      a.onmouseenter = a.onfocus = () => preview(a);
      a.onmouseleave = a.onblur = () => preview(null);
    }
    hub.style.minHeight = Math.max(60, edges.length * 10 + 12) + 'px';
    draw();
    preview(null);
    $('#canvas').scrollTop = 0;
    const card = $('article');
    card.replaceChildren();
    el('small', graph.categories[current.category], card);
    el('h2', current.term, card);
    el('p', current.definition, card);
    el('h3', current.sources.length === 1 ? 'Источник' : 'Источники', card);
    for (const source of current.sources) {
      const link = el('a', source.title.replace(' • ', ' · ') + ' ↗', card);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    el('h3', 'Web API', card);
    el('a', '/' + current.id, card).href = '/' + current.id;
    el('a', 'Данные в JSON', card).href = '/api/terms/' + current.id;
    card.scrollTop = 0;
  }

  function navigate(hash) {
    if (location.hash !== hash && !(hash === '#FASTAPI' && !location.hash))
      history.pushState({glossary: true}, '', hash);
    search.value = '';
    show();
    if (matchMedia('(max-width: 900px)').matches) $('section').scrollIntoView();
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    navigate(link.hash);
  });
  back.onclick = () => history.back();
  search.oninput = list;
  search.onkeydown = e => {
    if (e.key === 'Enter' && nav.querySelector('a')) {
      search.blur();
      navigate(nav.querySelector('a').hash);
    }
  };
  document.addEventListener('keydown', e => {
    if (e.key === '/' && e.target !== search && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      search.focus();
    }
  });
  window.onpopstate = show;
  new ResizeObserver(draw).observe($('#map'));
  show();
}
start().catch(() => {
  $('main').textContent = 'Не удалось загрузить глоссарий. Обновите страницу.';
});
