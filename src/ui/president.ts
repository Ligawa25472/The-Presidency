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

/* The stamp inked on each action card, where an emoji used to sit. */
const STAMP: Record<string, string> = {
  Economy: 'PESA', People: 'WATU', Integrity: 'UKWELI', Counties: 'KAUNTI',
  Resources: 'ARDHI', Security: 'USALAMA', Services: 'HUDUMA',
};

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
  let report: string[] = [
    'Advisor Wanjiku, at the door with your diary: "Five years, twenty quarters, three moves at a time. The country is watching — and so is the press gallery."',
  ];
  const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(st)); } catch { /* private mode */ } };
  const bar = (v: number, color = '#2ea36a') =>
    `<span class="pres-bar"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${color}"></i></span>`;

  /* The morning paper. It notices whatever you would rather it didn't. */
  const headline = (): string => {
    const a = st.approval.toFixed(0);
    if (st.protest > 55) return `THE DAILY MWANANCHI: "The streets are loud, State House is quiet" — protests at ${st.protest.toFixed(0)}, approval ${a}%.`;
    if (st.debt > 82) return `THE DAILY MWANANCHI: "Borrowed time" — debt at ${st.debt.toFixed(0)}% and the Treasury phones keep ringing.`;
    if (st.inflation > 9) return `THE DAILY MWANANCHI: "Unga, rent, fare — everything up but wages" — inflation ${st.inflation.toFixed(1)}%.`;
    if (st.corruption > 65) return `THE DAILY MWANANCHI: "Who ate the money?" — corruption index ${st.corruption.toFixed(0)} and climbing.`;
    if (st.approval >= 60) return `THE DAILY MWANANCHI: "The country is smiling back" — approval ${a}%, and even the opposition is short of insults.`;
    if (st.approval < 35) return `THE DAILY MWANANCHI: "Honeymoon over" — approval down to ${a}%. Mama Mboga has questions.`;
    return [
      `THE DAILY MWANANCHI: "Steady hands, restless country" — approval holds at ${a}%.`,
      `THE DAILY MWANANCHI: "Matatu fares, school fees, and you" — approval ${a}%, the talk of every stage.`,
      `THE DAILY MWANANCHI: "Quarter by quarter" — approval ${a}%. The opposition is sharpening pencils.`,
      `THE DAILY MWANANCHI: "What has the President done for us lately?" — approval ${a}%.`,
    ][st.quarter % 4];
  };

  function render() {
    save();
    const year = Math.floor((st.quarter - 1) / 4) + 1, q = ((st.quarter - 1) % 4) + 1;
    const county = hooks.getCounty();
    root.hidden = false;
    root.innerHTML = `
    <div class="pres-top">
      <div class="pres-title">STATE HOUSE <span>President · Year ${year}, quarter ${q} of 20</span></div>
      <div class="pres-approval"><strong>${st.approval.toFixed(0)}%</strong><span>of the country approves</span>${bar(st.approval, st.approval >= 50 ? '#2ea36a' : st.approval >= 35 ? '#f5b301' : '#e5484d')}</div>
      <div class="pres-ap" aria-label="${st.ap} moves left this quarter">${'●'.repeat(st.ap)}${'○'.repeat(3 - st.ap)}<span>moves left</span></div>
    </div>
    <div class="pres-chips" aria-label="The state of the country">
      <span>Treasury: KSh ${st.treasury.toFixed(0)}bn</span>
      <span class="${st.debt > 82 ? 'bad' : ''}">Debt ${st.debt.toFixed(0)}%</span>
      <span class="${st.inflation > 9 ? 'bad' : ''}">Inflation ${st.inflation.toFixed(1)}%</span>
      <span>${st.unemployment.toFixed(1)}% out of work</span>
      <span>Cost of living ${st.costLiving.toFixed(0)}</span>
      <span>Shilling: KSh ${st.shilling.toFixed(0)} to the dollar</span>
      <span class="${st.protest > 55 ? 'bad' : ''}">Protests ${st.protest.toFixed(0)}</span>
      <span>Corruption ${st.corruption.toFixed(0)}</span>
    </div>
    <nav class="pres-tabs" aria-label="President Simulator">
      ${(['govern','resources','security','services','cabinet','parliament','counties','people'] as const).map(t =>
        `<button data-tab="${t}" class="${tab === t ? 'is-on' : ''}">${{ govern:'Govern',resources:'Resources',security:'Security',services:'Services',cabinet:'Cabinet',parliament:'Parliament',counties:'Counties',people:'The People' }[t]}</button>`).join('')}
    </nav>
    <div class="pres-body">${body(county)}</div>
    <div class="pres-report" aria-live="polite"><p>${esc(headline())}</p>${report.slice(0, 3).map(r => `<p>${esc(r)}</p>`).join('')}</div>
    <div class="pres-foot">
      <button class="pres-new" id="pres-new">Start a new term</button>
      <button class="pres-end" id="pres-end" ${st.over || st.pendingCrisis ? 'disabled' : ''}>
        ${st.quarter >= 20 ? 'Finish the term — face the voters' : `Close the quarter, open Year ${Math.floor(st.quarter / 4) + 1} Q${(st.quarter % 4) + 1}`}</button>
    </div>
    ${st.pendingCrisis ? crisisHtml() : ''}
    ${st.over ? endHtml() : ''}`;
    wire(county);
  }

  function body(county: ReturnType<PresidentHooks['getCounty']>): string {
    const cards = (cats: string[]) => `<div class="pres-grid">${ACTIONS.filter(a => cats.includes(a.cat)).map(a => `
      <button class="pres-card" data-action="${a.id}" ${st.ap <= 0 || !!st.pendingCrisis ? 'disabled' : ''}>
        <span class="pres-card-icon">${esc(STAMP[a.cat] ?? a.cat.toUpperCase())}</span><strong>${a.title}</strong>
        <small>${a.desc}${a.needsCounty ? (county ? ` — in ${esc(county.name)}, where they are waiting` : ' — pick a county on the map first') : ''}</small>
        <em>${a.cat}</em></button>`).join('')}</div>`;
    const meters = (obj: Record<string, number>, invert = '') =>
      Object.entries(obj).map(([k, v]) =>
        `<p>${k} <strong>${v.toFixed(0)}</strong> ${bar(v, k === invert ? '#e5484d' : '#2ea36a')}</p>`).join('');
    if (tab === 'govern') return `<p class="pres-voice"><b>Advisor Wanjiku:</b> ${st.ap > 0
      ? `"${st.ap} move${st.ap === 1 ? '' : 's'} left this quarter. Spend ${st.ap === 1 ? 'it' : 'them'} like the cameras are already here — because they are."`
      : '"The diary is full, President. Close the quarter and let the country answer back."'}</p>`
      + cards(['Economy', 'People', 'Integrity', 'Counties']);
    if (tab === 'resources') return `<div class="pres-panel">
      <p class="pres-voice"><b>Mzee Barasa, from the riverbank:</b> "The land feeds us, President. Take gently, or it will present the bill itself."</p>
      <p>Environment <strong>${st.environment.toFixed(0)}</strong> ${bar(st.environment)}
      <small>Licences and royalties fill the Treasury every quarter. But poison a river or sell a forest cheap, and the county will remember at the ballot box — with interest. Counties expect their share, and they keep receipts.</small></p>
      ${meters(st.resources)}</div>` + cards(['Resources']);
    if (tab === 'security') return `<div class="pres-panel">
      <p class="pres-voice"><b>The General, standing very straight:</b> "Readiness is boring, President — until the night it is the only thing that matters."</p>
      ${meters(st.security, 'Terror risk')}
      <p class="pres-note">A ready force keeps terror risk down and lets traders sleep. Peacekeeping abroad earns respect, and the UN reimburses — slowly, but it pays.</p></div>`
      + cards(['Security']);
    if (tab === 'services') return `<div class="pres-panel">
      <p class="pres-voice"><b>Nurse Achieng, between patients:</b> "We can stretch, President. We cannot stretch forever. Send help that actually arrives."</p>
      ${meters(st.sectors)}
      <p class="pres-note">Clinics, classrooms, water, roads — this is the government people can touch. When it works, they say your name kindly at the market.</p></div>`
      + cards(['Services']);
    if (tab === 'cabinet') return `<p class="pres-voice"><b>Chief of Staff:</b> "Every empty chair is a headline, and every weak minister is a scandal with a date on it. Choose like it."</p>
      <div class="pres-list">${MINISTRIES.map(m => {
      const min = st.cabinet[m];
      return `<div class="pres-row"><div><strong>${m}</strong><br>
        ${min ? `${esc(min.name)}<small> Skill ${min.competence} · Loyalty ${min.loyalty} · Honesty ${min.integrity}${min.integrity < 48 ? ' — the gossip columns are circling' : ''}</small>`
              : '<span class="bad">VACANT — an empty chair, and every journalist in Nairobi has noticed.</span>'}</div>
        ${min ? `<button data-fire="${esc(m)}">Fire</button>` : ''}
        <select data-appoint="${esc(m)}" aria-label="Appoint ${m} CS">
          <option value="">Appoint someone…</option>
          ${st.candidates.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (skill ${c.competence}, honesty ${c.integrity})</option>`).join('')}
        </select></div>`; }).join('')}</div>`;
    if (tab === 'parliament') return `<div class="pres-panel">
      <p class="pres-voice"><b>A backbencher, smiling too much:</b> "We are with you, President. Mostly. Feed the coalition and we stay fed."</p>
      <p>Your coalition: <strong>${st.seats} of 349 seats</strong> ${bar(st.seats / 349 * 100)}</p>
      <p>Coalition loyalty — how many of those smiles are real: <strong>${st.cohesion.toFixed(0)}%</strong> ${bar(st.cohesion, '#f5b301')}</p>
      <p>Political capital in the bank: <strong>${st.capital.toFixed(0)}</strong></p>
      ${st.bill ? `<div class="pres-bill"><strong>On the order paper: ${esc(st.bill.title)}</strong>
        <small>The public backs it at ${st.bill.popularity}%. Whipping so far: +${st.bill.whip}. It goes to a vote when the quarter closes — pass it and it is law, lose it and the cameras find you first.</small>
        <button id="pres-whip" ${st.ap <= 0 || st.capital < 12 ? 'disabled' : ''}>Whip the MPs — tea, promises, 1 move, 12 capital</button></div>` : ''}
      <p class="pres-note">Bills vote at quarter end. Fall below 28% approval with under 175 seats and impeachment stops being a rumour${st.impeach ? ` — the risk is already ${st.impeach}%, and names are being collected` : '.'}</p></div>`;
    if (tab === 'counties') {
      const funded = Object.entries(st.countyProjects);
      return `<div class="pres-panel">
      <p class="pres-voice"><b>Your driver, leaning on the bus door:</b> "W A S D and we roll, boss — or tap a county on the map. Devolution money wins regions; showing up wins hearts."</p>
      <p>Where the bus is parked: <strong>${county ? `${esc(county.name)} (${esc(county.region)})` : 'nowhere yet — tap the map'}</strong>
      ${county ? `· Projects you have funded here: ${st.countyProjects[county.code] || 0}` : ''}</p>
      <button class="pres-big" data-action="county-fund" ${!county || st.ap <= 0 ? 'disabled' : ''}>Fund a project in ${county ? esc(county.name) : '…'} — and cut the ribbon yourself</button>
      <p class="pres-note">So far: ${funded.length} counties funded, ${funded.reduce((a, [, n]) => a + n, 0)} projects standing with your name on the plaque.
      How each region feels: ${Object.entries(st.regions).map(([r, v]) => `${r} ${v.toFixed(0)}%`).join(' · ')}</p></div>`;
    }
    return `<div class="pres-panel">
      <p class="pres-voice"><b>Mama Mboga, weighing your tomatoes and your promises:</b> "We hear speeches, President. We judge by the price of unga and whether the clinic has medicine."</p>
      <h3>Who is still clapping?</h3>
      ${Object.entries(st.groups).map(([g, v]) => `<p>${g} <strong>${v.toFixed(0)}%</strong> ${bar(v)}</p>`).join('')}
      <h3>And where?</h3>
      ${Object.entries(st.regions).map(([r, v]) => `<p>${r} <strong>${v.toFixed(0)}%</strong> ${bar(v, '#f5b301')}</p>`).join('')}
      <p class="pres-note">The press gallery's mood: ${st.media.toFixed(0)}%. The street's mood: protests at ${st.protest.toFixed(0)}. One of them shouts louder — guess which.</p></div>`;
  }
  function crisisHtml() {
    const c = st.pendingCrisis!;
    return `<div class="pres-crisis" role="alertdialog" aria-label="${esc(c.title)}">
      <p class="pres-voice"><b>The phone rang at 5 a.m.</b> By breakfast this is the only story in the country. Choose — and live with the headline.</p>
      <h2>${esc(c.title)}</h2><p>${esc(c.body)}</p>
      <button data-crisis="a">${esc(c.a.label)}</button>
      <button data-crisis="b">${esc(c.b.label)}</button></div>`;
  }
  function endHtml() {
    const re = reelection(st);
    return `<div class="pres-crisis pres-final" role="dialog" aria-label="End of term">
      <h2>${st.removed ? 'Impeached. The mace has fallen.' : re.win ? 'Re-elected — the country says endelea!' : 'The country has chosen someone else.'}</h2>
      <p class="pres-voice"><b>THE DAILY MWANANCHI, final edition of your term:</b> "${esc(re.msg)}"</p>
      <p><strong>How history will file you: ${esc(legacyGrade(st))}</strong></p>
      <p>Approval ${st.approval.toFixed(0)}% · Debt ${st.debt.toFixed(0)}% · Inflation ${st.inflation.toFixed(1)}% · Out of work ${st.unemployment.toFixed(1)}%</p>
      <button id="pres-again">${re.win ? 'Take the oath again — second term' : 'Governing again, wiser this time'}</button>
      <button id="pres-campaign">Back to the campaign bus</button></div>`;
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
      report = r.events.length ? r.events : ['A quiet quarter — the kind presidents pray for and journalists dread.'];
      if (r.passed) hooks.fanfare();
      hooks.onScene(st.pendingCrisis ? 'statehouse' : tab === 'parliament' ? 'parliament' : 'statehouse');
      render();
    };
    const again = root.querySelector<HTMLButtonElement>('#pres-again');
    if (again) again.onclick = () => { st = createPresidency(Date.now() % 100000); report = ['Advisor Wanjiku, new diary in hand: "Another term. The country gave you time — spend it better than the last lot."']; render(); };
    const camp = root.querySelector<HTMLButtonElement>('#pres-campaign');
    if (camp) camp.onclick = () => location.reload();
    const nw = root.querySelector<HTMLButtonElement>('#pres-new');
    if (nw) nw.onclick = () => {
      if (confirm('Hand back the keys and start a brand-new five-year term? The saved one will be replaced.')) {
        st = createPresidency(Date.now() % 100000);
        report = ['A fresh oath, a clean desk, twenty quarters. Make Kenya proud — or at least make the front page for the right reasons.']; render();
      }
    };
  }
  render();
  return { refresh: render };
}
