// Gedeelde schil voor de kleinere apps onder de hub (Verlanglijstje, Paklijsten, Spelscores): thema, kopbalk,
// bouwstenen voor het scherm, meldingen onderin, "bezig"-slot en de controle of de app aan staat.
//
//   const S = shell('packing', 'Paklijsten');
//   S.mount(html)          // scherm tekenen (of de uitleg waarom de app niet kan: S.gate())
//   S.run(el, fn)          // één actie tegelijk, fouten als melding
import { account, applyTheme, esc, registerSW, canUse, CLOUD } from './family.js';

const ICON_BACK = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
export const CHEV = '<svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
export const navBar = (left, title = '', right = '') => `<header class="nav" id="nav"><div class="nav-l">${left || ''}</div><div class="nav-t">${title}</div><div class="nav-r">${right}</div></header>`;
export const hubLink = () => `<a class="nb back" href="../" aria-label="Naar alle apps">${ICON_BACK}<span>Apps</span></a>`;
export const backTo = (v, txt) => `<button class="nb back" data-a="go" data-v="${v}">${ICON_BACK}<span>${txt}</span></button>`;
export const lt = (t, sub) => `<div class="lt"><h1 tabindex="-1">${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
export const sec = (head, body, foot) => `<section class="sec">${head ? `<h2 class="sec-h">${head}</h2>` : ''}${body}${foot ? `<p class="sec-f">${foot}</p>` : ''}</section>`;
export const seg = (items, cur, a) => `<div class="segc" role="group">${items.map(([v, l]) => `<button data-a="${a}" data-v="${esc(v)}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
export const field = (id, label, value, attrs = '') => `<label class="cell field"><span class="fl">${label}</span><input id="${id}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
export const toggle = (on, a, label, disabled) => `<button class="toggle" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" data-a="${a}" ${disabled ? 'disabled' : ''}></button>`;
export const val = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
// Niet opnieuw tekenen terwijl iemand typt (dan sluit het toetsenbord).
export const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
export const need = () => { if (!navigator.onLine) throw new Error('Geen verbinding. Probeer het straks opnieuw.'); };

export function shell(APP, name) {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  registerSW('../');
  const me = account(), $ = s => document.querySelector(s);

  function gate() {
    if (!CLOUD) return `${name} werkt alleen met een gezin online.`;
    if (!me) return `${name} deel je met je gezin. <a href="../?login">Log in</a> om het te zien.`;
    if (!me.teamId) return `${name} deel je met je gezin. <a href="../?view=family">Maak een gezin of sluit je aan</a>.`;
    if (!canUse(APP)) return `${name} staat niet aan voor jou in dit gezin. Een beheerder kan de app aanzetten bij <b>Gezin → Apps</b> in het startscherm.`;
    return '';
  }
  const onScroll = () => { const n = document.getElementById('nav'); if (n) n.classList.toggle('scrolled', window.scrollY > 4); };
  addEventListener('scroll', onScroll, { passive: true });
  function mount(view) {
    const g = gate();
    $('#app').innerHTML = g ? navBar(hubLink()) + '<main>' + lt(name) + `<div class="card"><p>${g}</p></div></main>` : view();
    onScroll();
  }

  let timer = null, action = null;
  function toast(msg, kind, act) {
    action = act || null;
    $('#toast').innerHTML = `<div class="t ${kind || ''}" role="status">${esc(msg)}${act ? ` <button class="undo" data-a="toastact">${esc(act.label)}</button>` : ''}</div>`;
    clearTimeout(timer); timer = setTimeout(() => { $('#toast').innerHTML = ''; action = null; }, act ? 6000 : 3200);
  }
  const toastAct = () => { const f = action; $('#toast').innerHTML = ''; action = null; if (f) run(null, f.fn); };

  // Fouten in gewone taal: zonder verbinding, of als de tabel nog niet in de database staat (404).
  const text = e => e instanceof TypeError ? 'Geen verbinding. Probeer het straks opnieuw.' : e.status === 404 ? `${name} is nog niet klaar op de server. Probeer het later opnieuw.` : e.message || String(e);
  let busy = false;
  async function run(el, fn) {
    if (busy) return; busy = true; if (el) el.disabled = true;
    try { await fn(); } catch (e) { toast(text(e), 'err'); }
    finally { busy = false; if (el && el.isConnected) el.disabled = false; }
  }
  return { me, FAMILY: me && me.teamId ? me.teamId : null, $, gate, mount, toast, toastAct, run, text, busy: () => busy };
}
