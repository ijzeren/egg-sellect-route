// Openbare pagina van één verlanglijst: "Lijstje van …". Iedereen met de link (list.html#<token>) kan hem zien en
// afvinken wat al geregeld is, zonder account. Praat alleen met de functies wish_public_list en wish_public_claim.
//   - KEY: willekeurige sleutel op deze telefoon, waarmee je je eigen vinkjes herkent en kunt terugdraaien
//   - van wie de lijst is, ziet hier nooit wat er is afgevinkt (de server laat het weg als die is ingelogd)
//   - bewust geen service worker: een bezoeker hoeft de app niet op zijn telefoon te krijgen
import { CFG, CLOUD, account, api, applyTheme, esc, storage } from '../shared/family.js';
import { lt, sec } from '../shared/shell.js';
import * as W from './plan.js';

applyTheme();
const $ = s => document.querySelector(s);
const token = () => W.tokenFrom(location.hash);
const KEY = (() => {
  // Niet onder 'family:': die sleutels gaan weg bij uitloggen of wisselen van account
  try { let k = localStorage.getItem('thuis-guest-key'); if (!k) localStorage.setItem('thuis-guest-key', k = crypto.randomUUID()); return k; } catch (e) { return crypto.randomUUID(); }
})();
let list = null, state = 'load', open = '', busy = false;

// Met account als het kan (dan weet de server wie je bent), anders zonder.
const viewer = () => (storage.raw('eggselent-sync-v1', {}) || {}).userId || null;
async function rpc(name, body) {
  const path = `/rest/v1/rpc/${name}`, full = { p_token: token(), p_key: KEY, p_viewer: viewer(), ...body };
  if (account()) { try { return await api(path, { method: 'POST', body: full }); } catch (e) { if (!e.auth && e.status !== 401) throw e; } }
  const res = await fetch(CFG.supabaseUrl + path, { method: 'POST', headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify(full) });
  const d = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error((d && d.message) || 'Serverfout ' + res.status), { status: res.status });
  return d;
}
let timer = null;
function toast(msg, kind) { $('#toast').innerHTML = `<div class="t ${kind || ''}" role="status">${esc(msg)}</div>`; clearTimeout(timer); timer = setTimeout(() => { $('#toast').innerHTML = ''; }, 3200); }
const text = e => e instanceof TypeError ? 'Geen verbinding. Probeer het straks opnieuw.' : e.message;

async function load() {
  if (!CLOUD || !token()) { state = 'gone'; return render(); }
  try { list = await rpc('wish_public_list'); state = list ? 'ok' : 'gone'; }
  catch (e) { if (state !== 'ok') state = 'error'; else toast(text(e), 'err'); }
  if (!open) render();
}

const sub = w => [w.price_cents != null ? W.fmtPrice(w.price_cents) : '', W.occasionLabel(w.occasion), w.note].filter(Boolean).map(esc).join(' · ');
function item(w) {
  const s = sub(w), id = esc(w.id);
  const url = w.url && W.cleanUrl(w.url) ? `<a class="link" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">Bekijk bij ${esc(W.host(w.url))}</a>` : '';
  const status = w.mine ? `<span class="st claimed">✓ Jij koopt dit</span>` : w.taken ? '<span class="st claimed">✓ Al geregeld</span>' : '';
  const ask = open === w.id ? `<form class="buy" data-f="buy"><input id="who" maxlength="40" autocomplete="name" placeholder="Je naam (mag leeg)" aria-label="Je naam, mag leeg" value="${esc(storage.raw('thuis-guest-name', ''))}">
    <div class="row"><button class="btn small-btn" type="submit">Ik koop dit</button><button class="btn gray small-btn" type="button" data-a="close">Annuleer</button></div></form>` : '';
  const box = list.claims ? `<button class="check" data-a="tick" data-id="${id}" role="checkbox" aria-checked="${!!w.taken}" ${w.taken && !w.mine ? 'disabled' : ''} aria-label="${esc(w.title)}: ik koop dit"></button>` : '';
  return `<div class="cell item ${w.taken ? 'taken' : ''}">${box}<div class="tx"><span class="tt">${esc(w.title)}</span>${s ? `<span class="st">${s}</span>` : ''}${url || status ? `<div class="links">${url}${status}</div>` : ''}${ask}</div></div>`;
}
const promo = () => account() ? sec('', '<a class="btn gray" href="./">Naar mijn verlanglijstjes</a>')
  : sec('Zelf een lijstje maken?', '<a class="btn" href="../?start=wishlist">Maak gratis een account</a>', 'Maak je eigen gezin aan, zet je lijstjes erin en deel ze met wie je wilt. Je hebt alleen een e-mailadres nodig.');
function render() {
  let h = '<main class="pub-top">';
  if (state === 'load') h += '<p class="muted">Laden…</p>';
  else if (state === 'error') h += lt('Geen verbinding') + '<div class="card"><p>Het lijstje kon niet worden opgehaald.</p></div><div class="sec"><button class="btn" data-a="again">Probeer opnieuw</button></div>';
  else if (state === 'gone') h += lt('Dit lijstje is er niet') + '<div class="card"><p>De link klopt niet, of het lijstje wordt niet meer gedeeld. Vraag om een nieuwe link.</p></div>' + promo();
  else {
    h += lt(list.name ? `Lijstje van ${esc(list.name)}` : 'Verlanglijstje', esc(list.title));
    if (list.own) h += '<div class="banner blue mb"><div><b>Dit is je eigen lijst.</b> Zo zien anderen hem. Zij kunnen afvinken wat ze kopen; dat laten we jou niet zien.</div></div>';
    else if (list.claims && list.wishes.length) h += `<p class="sec-f">Koop je iets? Vink het af, dan koopt niemand het dubbel.${list.name && list.account ? ` ${esc(list.name)} ziet niet wat is afgevinkt.` : ''}</p>`;
    h += list.wishes.length ? `<div class="grp">${list.wishes.map(item).join('')}</div>` : '<div class="card"><p class="muted">Er staat nog niets op dit lijstje.</p></div>';
    h += promo();
  }
  $('#app').innerHTML = h + '</main>';
  document.title = state === 'ok' && list.name ? `Lijstje van ${list.name}` : 'Verlanglijstje';
}
async function claim(id, on, name = '') {
  if (busy) return; busy = true;
  try {
    const r = await rpc('wish_public_claim', { p_wish: id, p_name: name, p_on: on });
    open = ''; list = await rpc('wish_public_list') || list; render();
    toast(r === 'taken' ? 'Iemand anders was je net voor.' : on ? 'Afgevinkt. De anderen zien dat het geregeld is.' : 'Weer vrij voor de anderen.', r === 'taken' ? 'err' : '');
  } catch (e) { toast(text(e), 'err'); } finally { busy = false; }
}
document.addEventListener('submit', ev => {
  ev.preventDefault(); if (ev.target.dataset.f !== 'buy') return;
  const name = $('#who').value.trim();
  try { localStorage.setItem('thuis-guest-name', JSON.stringify(name)); } catch (e) {}
  claim(open, true, name);
});
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  switch (el.dataset.a) {
    case 'tick': { const w = list.wishes.find(x => x.id === el.dataset.id); if (!w) return; if (w.mine) { claim(w.id, false); break; } open = open === w.id ? '' : w.id; render(); break; }
    case 'close': open = ''; render(); break;
    case 'again': state = 'load'; render(); load(); break;
  }
});
addEventListener('hashchange', () => { open = ''; state = 'load'; render(); load(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
render(); load();
