import { ACTIONS, MINISTRIES, createPresidency, applyAction, whipBill, fireMinister,
  appointMinister, resolveCrisis, endQuarter, legacyGrade, reelection, ensureState,
  type Presidency } from '../game/president.mjs';

export interface PresidentHooks {
  getCounty: () => { code: number; name: string; region: string } | null;
  onScene: (place: 'statehouse' | 'parliament' | 'county') => void;
  toast: (msg: string) => void;
  fanfare: () => void;
}
const SAVE_KEY = 'the-presidency-save-v1';
const esc = (v: string) => v.replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));

export function hasPresidentSave(): boolean {
  try { const s = localStorage.getItem(SAVE_KEY); return !!s && !JSON.parse(s).over; }
  catch { return false; }
}

export function mountPresident(root: HTMLElement, hooks: PresidentHooks) {
  let st: Presidency;
  try {
    const saved = localStorage.getItem(SAVE_KEY);
    st = saved ? ensureState(JSON.parse(saved)) : createPresidency();
    if (st.over) st = createPresidency(Date.now() % 100000);
  } catch { st = createPresidency(); }
  let tab: 'govern'|'resources'|'security'|'services'|'cabinet'|'parliament'|'counties'|'people' = 'govern';
  let report: string[] = ['🇰🇪 You are President! Govern well for 5 years (20 quarters). 3 moves each quarter.'];
  const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(st)); } catch { /* private mode */ } };
  const bar = (v: number, color = '#2ea36a') =>
    `<span class="pres-bar"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${color}"></i></span>`;

  function render() {
    save();
    const year = Math.floor((st.quarter - 1) / 4) + 1, q = ((st.quarter - 1) % 4) + 1;
    const county = hooks.getCounty();
    root.hidden = false;
    root.innerHTML = `
    <div class="pres-top">
      <div class="pres-title">🏛️ PRESIDENT <span>Year ${year} · Q${q} of 20</span></div>
      <div class="pres-approval"><strong>${st.approval.toFixed(0)}%</strong><span>approval</span>${bar(st.approval, st.approval >= 50 ? '#2ea36a' : st.approval >= 35 ? '#f5b301' : '#e5484d')}</div>
      <div class="pres-ap" aria-label="${st.ap} moves left">${'●'.repeat(st.ap)}${'○'.repeat(3 - st.ap)}<span>moves</span></div>
    </div>
    <div class="pres-chips" aria-label="Economy">
      <span>💰 Treasury KSh ${st.treasury.toFixed(0)}bn</span>
      <span class="${st.debt > 82 ? 'bad' : ''}">💳 Debt ${st.debt.toFixed(0)}%</span>
      <span class="${st.inflation > 9 ? 'bad' : ''}">📈 Inflation ${st.inflation.toFixed(1)}%</span>
      <span>💼 Jobs: ${st.unemployment.toFixed(1)}% unemployed</span>
      <span>🛒 Cost of living ${st.costLiving.toFixed(0)}</span>
      <span>💱 KSh ${st.shilling.toFixed(0)}/$</span>
      <span class="${st.protest > 55 ? 'bad' : ''}">📢 Protest ${st.protest.toFixed(0)}</span>
      <span>⚖️ Corruption ${st.corruption.toFixed(0)}</span>
    </div>
    <nav class="pres-tabs" aria-label="President Simulator">
      ${(['govern','resources','security','services','cabinet','parliament','counties','people'] as const).map(t =>
        `<button data-tab="${t}" class="${tab === t ? 'is-on' : ''}">${{ govern:'👑 Govern',resources:'⛏️ Resources',security:'🛡️ Security',services:'🏥 Services',cabinet:'👥 Cabinet',parliament:'🏛️ Parliament',counties:'🗺️ Counties',people:'❤️ People' }[t]}</button>`).join('')}
    </nav>
    <div class="pres-body">${body(county)}</div>
    <div class="pres-report" aria-live="polite">${report.slice(0, 4).map(r => `<p>${esc(r)}</p>`).join('')}</div>
    <div class="pres-foot">
      <button class="pres-new" id="pres-new">↺ New term</button>
      <button class="pres-end" id="pres-end" ${st.over || st.pendingCrisis ? 'disabled' : ''}>
        ${st.quarter >= 20 ? '🗳️ Finish term — election!' : `End quarter → Year ${Math.floor(st.quarter / 4) + 1} Q${(st.quarter % 4) + 1}`}</button>
    </div>
    ${st.pendingCrisis ? crisisHtml() : ''}
    ${st.over ? endHtml() : ''}`;
    wire(county);
  }

  function body(county: ReturnType<PresidentHooks['getCounty']>): string {
    const cards = (cats: string[]) => `<div class="pres-grid">${ACTIONS.filter(a => cats.includes(a.cat)).map(a => `
      <button class="pres-card" data-action="${a.id}" ${st.ap <= 0 || !!st.pendingCrisis ? 'disabled' : ''}>
        <span class="pres-card-icon">${a.icon}</span><strong>${a.title}</strong>
        <small>${a.desc}${a.needsCounty ? (county ? ` — ${esc(county.name)}` : ' — tap a county first') : ''}</small>
        <em>${a.cat}</em></button>`).join('')}</div>`;
    const meters = (obj: Record<string, number>, invert = '') =>
      Object.entries(obj).map(([k, v]) =>
        `<p>${k} <strong>${v.toFixed(0)}</strong> ${bar(v, k === invert ? '#e5484d' : '#2ea36a')}</p>`).join('');
    if (tab === 'govern') return cards(['Economy', 'People', 'Integrity', 'Counties']);
    if (tab === 'resources') return `<div class="pres-panel">
      <p>🌿 Environment <strong>${st.environment.toFixed(0)}</strong> ${bar(st.environment)}
      <small> Licences & royalties feed the treasury every quarter — pollution and corruption push back. Counties expect their share.</small></p>
      ${meters(st.resources)}</div>` + cards(['Resources']);
    if (tab === 'security') return `<div class="pres-panel">${meters(st.security, 'Terror risk')}
      <p class="pres-note">Readiness lowers terror risk. Peacekeeping earns respect and UN reimbursement.</p></div>`
      + cards(['Security']);
    if (tab === 'services') return `<div class="pres-panel">${meters(st.sectors)}</div>`
      + cards(['Services']);
    if (tab === 'cabinet') return `<div class="pres-list">${MINISTRIES.map(m => {
      const min = st.cabinet[m];
      return `<div class="pres-row"><div><strong>${m}</strong><br>
        ${min ? `${esc(min.name)}<small> Skill ${min.competence} · Loyalty ${min.loyalty} · Honesty ${min.integrity}${min.integrity < 48 ? ' ⚠️ scandal risk' : ''}</small>`
              : '<span class="bad">VACANT — appoint someone!</span>'}</div>
        ${min ? `<button data-fire="${esc(m)}">Fire</button>` : ''}
        <select data-appoint="${esc(m)}" aria-label="Appoint ${m} CS">
          <option value="">Appoint…</option>
          ${st.candidates.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (skill ${c.competence}, honesty ${c.integrity})</option>`).join('')}
        </select></div>`; }).join('')}</div>`;
    if (tab === 'parliament') return `<div class="pres-panel">
      <p>🪑 Your coalition: <strong>${st.seats} / 349 seats</strong> ${bar(st.seats / 349 * 100)}</p>
      <p>🤝 Coalition loyalty: <strong>${st.cohesion.toFixed(0)}%</strong> ${bar(st.cohesion, '#f5b301')}</p>
      <p>⭐ Political capital: <strong>${st.capital.toFixed(0)}</strong></p>
      ${st.bill ? `<div class="pres-bill"><strong>📜 ${esc(st.bill.title)}</strong>
        <small>Public support ${st.bill.popularity}% · Whipping +${st.bill.whip}</small>
        <button id="pres-whip" ${st.ap <= 0 || st.capital < 12 ? 'disabled' : ''}>📣 Whip MPs (1 move, 12 capital)</button></div>` : ''}
      <p class="pres-note">Bills vote at quarter end. Approval below 28% with under 175 seats = impeachment danger${st.impeach ? ` — RISK ${st.impeach}%!` : '.'}</p></div>`;
    if (tab === 'counties') {
      const funded = Object.entries(st.countyProjects);
      return `<div class="pres-panel">
      <p>🗺️ Drive your bus (W A S D) or tap a county, then fund its project. Devolution money wins regions.</p>
      <p>Selected: <strong>${county ? `${esc(county.name)} (${esc(county.region)})` : 'none — tap the map'}</strong>
      ${county ? `· Projects here: ${st.countyProjects[county.code] || 0}` : ''}</p>
      <button class="pres-big" data-action="county-fund" ${!county || st.ap <= 0 ? 'disabled' : ''}>🏗️ Fund project in ${county ? esc(county.name) : '…'}</button>
      <p class="pres-note">Projects funded: ${funded.length} counties, ${funded.reduce((a, [, n]) => a + n, 0)} total.
      Region approval: ${Object.entries(st.regions).map(([r, v]) => `${r} ${v.toFixed(0)}%`).join(' · ')}</p></div>`;
    }
    return `<div class="pres-panel">
      <h3>Who loves you?</h3>
      ${Object.entries(st.groups).map(([g, v]) => `<p>${g} <strong>${v.toFixed(0)}%</strong> ${bar(v)}</p>`).join('')}
      <h3>Regions</h3>
      ${Object.entries(st.regions).map(([r, v]) => `<p>${r} <strong>${v.toFixed(0)}%</strong> ${bar(v, '#f5b301')}</p>`).join('')}
      <p class="pres-note">📰 Media mood ${st.media.toFixed(0)}% · 📢 Protest level ${st.protest.toFixed(0)}%</p></div>`;
  }
  function crisisHtml() {
    const c = st.pendingCrisis!;
    return `<div class="pres-crisis" role="alertdialog" aria-label="${esc(c.title)}">
      <h2>${esc(c.title)}</h2><p>${esc(c.body)}</p>
      <button data-crisis="a">${esc(c.a.label)}</button>
      <button data-crisis="b">${esc(c.b.label)}</button></div>`;
  }
  function endHtml() {
    const re = reelection(st);
    return `<div class="pres-crisis pres-final" role="dialog" aria-label="End of term">
      <h2>${st.removed ? '💥 Impeached!' : re.win ? '🎉 RE-ELECTED!' : '🗳️ Election lost'}</h2>
      <p>${esc(re.msg)}</p><p><strong>Legacy: ${esc(legacyGrade(st))}</strong></p>
      <p>Approval ${st.approval.toFixed(0)}% · Debt ${st.debt.toFixed(0)}% · Inflation ${st.inflation.toFixed(1)}% · Unemployment ${st.unemployment.toFixed(1)}%</p>
      <button id="pres-again">${re.win ? '▶ Second term' : '↺ Try governing again'}</button>
      <button id="pres-campaign">🎮 Back to campaign game</button></div>`;
  }
  function wire(county: ReturnType<PresidentHooks['getCounty']>) {
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b => b.onclick = () => {
      tab = b.dataset.tab as typeof tab;
      hooks.onScene(tab === 'parliament' ? 'parliament' : tab === 'counties' ? 'county' : 'statehouse');
      render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b => b.onclick = () => {
      const r = applyAction(st, b.dataset.action!, county);
      hooks.toast(r.msg); if (r.ok) hooks.fanfare(); render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-fire]').forEach(b => b.onclick = () => {
      hooks.toast(fireMinister(st, b.dataset.fire!).msg); render();
    });
    root.querySelectorAll<HTMLSelectElement>('[data-appoint]').forEach(sel => sel.onchange = () => {
      if (sel.value) { hooks.toast(appointMinister(st, sel.dataset.appoint!, sel.value).msg); render(); }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-crisis]').forEach(b => b.onclick = () => {
      hooks.toast(resolveCrisis(st, b.dataset.crisis!).msg); render();
    });
    const whip = root.querySelector<HTMLButtonElement>('#pres-whip');
    if (whip) whip.onclick = () => { hooks.toast(whipBill(st).msg); render(); };
    const end = root.querySelector<HTMLButtonElement>('#pres-end');
    if (end) end.onclick = () => {
      const r = endQuarter(st);
      report = r.events.length ? r.events : ['A quiet quarter.'];
      if (r.passed) hooks.fanfare();
      hooks.onScene(st.pendingCrisis ? 'statehouse' : tab === 'parliament' ? 'parliament' : 'statehouse');
      render();
    };
    const again = root.querySelector<HTMLButtonElement>('#pres-again');
    if (again) again.onclick = () => { st = createPresidency(Date.now() % 100000); report = ['🇰🇪 A new term begins!']; render(); };
    const camp = root.querySelector<HTMLButtonElement>('#pres-campaign');
    if (camp) camp.onclick = () => location.reload();
    const nw = root.querySelector<HTMLButtonElement>('#pres-new');
    if (nw) nw.onclick = () => {
      if (confirm('Start a brand-new 5-year term? Saved progress will be replaced.')) {
        st = createPresidency(Date.now() % 100000);
        report = ['🇰🇪 New term. 20 quarters to make Kenya proud.']; render();
      }
    };
  }
  render();
  return { refresh: render };
}
