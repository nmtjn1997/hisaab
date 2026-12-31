const wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], out = [];
const see = (s) => $$(s).find((e) => e.getClientRects().length), S = () => JSON.parse(localStorage.getItem('hisaab:v1'));
const mod = (f) => import(new URL('js/' + f, location.href.split('#')[0]).href);
const go = async (h) => { location.hash = h; await wait(900); };
const type = (e, v) => { e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
const step = async (name, f) => { try { out.push(`${name}: ${await f() ?? 'ok'}`); } catch (e) { out.push(`${name}: FAIL ${e ? e.message : "rejected with null"}`); } };
await wait(1000); await go('#/demo');
const g = Object.keys(S().groups)[0], had = new Set(Object.keys(S().expenses)), e0 = [...had][0];
for (const p of ['#/', '#/groups', '#/people', '#/stats', '#/search', '#/settings', `#/g/${g}`, `#/g/${g}/balances`, `#/g/${g}/insights`, `#/g/${g}/members`, `#/g/${g}/history`, `#/g/${g}/report`, `#/e/${e0}`, `#/e/${e0}/edit`, '#/add']) {
  await step('page ' + p.replace(g, 'G').replace(e0, 'E'), async () => {
    await go(p);
    if ($('#view').innerText.trim().length < 20) return 'EMPTY';
    return document.documentElement.scrollWidth > innerWidth ? `WIDER than the screen: ${document.documentElement.scrollWidth}` : 'ok';
  });
}
await step('add by text', async () => {
  await go('#/add?g=' + g); type($('#smart'), 'Rahul ne khane ke 1200 diye'); await wait(3300); $('#save').click(); await wait(1500);
  const e = Object.values(S().expenses).find((x) => !had.has(x.id));
  return e ? `${e.desc} ${e.amount / 100} by ${Object.keys(e.paid).map((i) => S().people[i].name)}` : 'NOT SAVED ' + $('#save')?.innerText;
});
await step('date box', async () => {
  await go('#/add?g=' + g); const d = $('input[type=date]');
  return d ? `${d.value}, ${Math.round(d.getBoundingClientRect().width)} px wide` : 'none';
});
await step('take a person out', async () => {
  await go(`#/g/${g}/members`); const n = $$('.prow').length;
  $$('[aria-label^="Options for"]').pop().click(); await wait(600);
  see('.sheet [data-x]:last-of-type') && $$('.sheet [data-x]').find((b) => /remove/i.test(b.innerText)).click(); await wait(600);
  see('.sheet [data-ok]').click(); await wait(900);
  return `${n} rows, then ${$$('.prow').length}`;
});
await step('photo store', async () => {
  const St = await mod('store.js'); await St.putReceipt('x1', new Blob(['abc'], { type: 'image/png' }));
  const b = await St.getReceipt('x1'); return b?.size === 3 ? 'ok' : 'got ' + b;
});
await step('picture and link helpers', async () => { const a = await mod('card.js'), b = await mod('share.js'); return Object.keys(a).join() + ' / ' + Object.keys(b).join() + ' / compression ' + ('CompressionStream' in window); });
await step('mic', async () => {
  await go('#/add?g=' + g); $('[data-mic], [data-act=speak]').click(); await wait(2500);
  return $('.listen') ? $('.listen').innerText.replace(/\s+/g, ' ').slice(0, 160) : 'no mic window ' + ($('.toast')?.innerText || '');
});
return out.join('\n');
