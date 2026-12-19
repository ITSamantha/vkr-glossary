const assert = require('node:assert/strict');
const {test} = require('node:test');
const base = process.env.BASE_URL || 'http://127.0.0.1:8080';
const get = path => fetch(base + path);

test('Словарь, граф и поиск по каждому имени', async () => {
  assert.equal(await (await get('/readyz')).text(), 'OK');
  const terms = await (await get('/api/terms')).json();
  const graph = await (await get('/api/graph')).json();
  const ids = new Set(terms.map(t => t.id));
  assert.equal(ids.size, terms.length);
  assert.deepEqual(graph.nodes, terms.map(({id,term,category}) => ({id,term,category})));
  for (const {from,to,label} of graph.edges) {
    assert.ok(ids.has(from) && ids.has(to) && label);
  }
  for (const t of terms) {
    assert.ok(graph.categories[t.category] && t.definition && t.sources.length);
    assert.ok(graph.edges.some(e => e.to === t.id || e.from === t.id));
    for (const key of [t.id,t.term,...(t.aliases || [])]) {
      const response = await get('/'+encodeURIComponent(key.toLowerCase()));
      assert.equal(await response.text(), t.definition);
    }
    assert.deepEqual(await (await get('/api/terms/'+t.id)).json(), t);
  }
});
test('Обработка ошибок', async () => {
  assert.equal((await get('/absent')).status,404);
  assert.equal((await get('/%ZZ')).status,400);
  assert.equal((await fetch(base+'/FASTAPI',{method:'POST'})).status,405);
  assert.equal((await get('/readyz')).status,200);
});
