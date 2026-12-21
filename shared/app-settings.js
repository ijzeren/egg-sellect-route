// Instellingen van een app voor het hele gezin (team_apps.settings) en de schakelaars voor Functies aan/uit.
// Voor de apps onder de hub (ES-module); Egg-sellent heeft hetzelfde in eggs/index.html.
//
//   const S = appSettings('groceries', () => render());
//   const feat = id => S.feat(id);          // ziet deze gebruiker de functie? (shared/features.js)
//   await S.load();                         // samen met de rest van load(); tekent opnieuw als er iets veranderde
//   S.section(sec)                          // sectie "Functies" voor het scherm Instellingen (knoppen data-a="feature")
//   S.setValue(key, oud => nieuw)           // andere gezinsinstelling, ook alleen de gezinsbeheerder; lezen met S.get()
//   S.setFeature(id, stand)                 // alleen de gezinsbeheerder (RLS apps_admin = is_admin)
//
// De laatst opgehaalde stand staat op de telefoon (family:<app>:<gezin>:appSettings), zodat de app ook offline
// en bij het openen meteen de goede functies laat zien. Standaard staat alles aan, dus zonder kopie verandert er niets.
import './features.js';
import { storage, account, api, esc } from './family.js';

const F = globalThis.ThuisFeatures;

export function appSettings(app, onChange = () => {}) {
  const me = account(), team = me && me.teamId, KEY = `${team}:appSettings`;
  let settings = (team && storage.get(app, KEY)) || {}, pending = false;
  const famAdmin = () => !!(me && me.role === 'admin');
  // Test = alleen beheerders: de gezinsbeheerder of wie in deze app beheerder is
  const appAdmin = () => famAdmin() || !!(me && me.apps && me.apps[app] && me.apps[app].role === 'admin');
  const feat = id => F.on(settings, app, id, appAdmin());
  const keep = s => { settings = s || {}; if (team) storage.set(app, KEY, settings); };

  async function load() {
    if (!team || pending) return;
    try {
      const rows = await api(`/rest/v1/team_apps?team_id=eq.${team}&app=eq.${app}&select=settings`);
      if (pending) return;
      const next = (rows && rows[0] && rows[0].settings) || {};
      const changed = JSON.stringify(next) !== JSON.stringify(settings);
      keep(next);
      if (changed) onChange();
    } catch (e) { /* offline of geen toegang: de kopie op de telefoon blijft staan */ }
  }

  // Eerst de nieuwste instellingen lezen, dan alleen features aanpassen: zo blijft de rest van settings staan.
  async function setFeature(id, value) {
    if (!famAdmin() || !team) return;
    if (!navigator.onLine) throw new Error('Geen verbinding. Probeer het straks opnieuw.');
    const before = settings;
    keep({ ...before, features: F.set(before, app, id, value) }); pending = true; onChange();
    try {
      const rows = await api(`/rest/v1/team_apps?team_id=eq.${team}&app=eq.${app}&select=settings`);
      const fresh = (rows && rows[0] && rows[0].settings) || {};
      const next = { ...fresh, features: F.set(fresh, app, id, value) };
      await api(`/rest/v1/team_apps?team_id=eq.${team}&app=eq.${app}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { settings: next, updated_at: new Date().toISOString() } });
      keep(next);
    } catch (e) {
      keep(before); onChange();
      throw e instanceof TypeError ? new Error('Geen verbinding. Probeer het straks opnieuw.') : e;
    } finally { pending = false; }
  }

  // Andere instelling van deze app voor het hele gezin bewaren (settings[key]); alleen de gezinsbeheerder.
  // change(huidige waarde van de server) → nieuwe waarde, zodat twee beheerders elkaar niet overschrijven.
  async function setValue(key, change) {
    if (!famAdmin() || !team) throw new Error('Dit stelt de gezinsbeheerder in.');
    if (!navigator.onLine) throw new Error('Geen verbinding. Probeer het straks opnieuw.');
    pending = true;
    try {
      const rows = await api(`/rest/v1/team_apps?team_id=eq.${team}&app=eq.${app}&select=settings`);
      const fresh = (rows && rows[0] && rows[0].settings) || {}, next = { ...fresh, [key]: change(fresh[key]) };
      await api(`/rest/v1/team_apps?team_id=eq.${team}&app=eq.${app}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { settings: next, updated_at: new Date().toISOString() } });
      keep(next);
    } finally { pending = false; }
  }

  // Sectie "Functies": per functie Aan / Test / Uit. Een uitbreiding staat ingesprongen onder haar functie.
  function section(sec) {
    if (!team) return '';
    const list = F.list(app); if (!list.length) return '';
    const dis = famAdmin() ? '' : 'disabled';
    const rows = list.map(f => {
      const st = F.state(settings, app, f.id), parent = f.parent ? list.find(p => p.id === f.parent) : null;
      const blocked = parent && F.state(settings, app, parent.id) === 'off';
      return `<div class="cell stack"${parent ? ' style="padding-left:32px"' : ''}><span class="tx"><span class="tt">${parent ? '↳ ' : ''}${esc(f.name)}</span><span class="st">${esc(f.about)}${blocked ? ` Werkt niet zolang ${esc(parent.name)} uit staat.` : ''}</span></span>
      <div class="segc" role="group" aria-label="${esc(f.name)}">${Object.entries(F.STATES).map(([k, l]) => `<button data-a="feature" data-f="${esc(f.id)}" data-v="${k}" ${dis} aria-pressed="${st === k}">${l}</button>`).join('')}</div></div>`;
    });
    return sec('Functies', `<div class="grp">${rows.join('')}</div>`,
      `Voor het hele gezin. Test = alleen beheerders zien het: zo probeer je iets uit voordat iedereen het krijgt. Wat al is ingevoerd blijft bewaard als je iets uitzet. <a href="../?article=functies">Hoe werkt het?</a>${famAdmin() ? '' : ' Dit stelt de gezinsbeheerder in.'}`);
  }

  return { feat, load, setFeature, setValue, section, famAdmin, appAdmin, get: () => settings };
}
