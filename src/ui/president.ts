import { ACTIONS, MINISTRIES, createPresidency, applyAction, whipBill, fireMinister,
  appointMinister, resolveCrisis, endQuarter, legacyGrade, reelection, ensureState,
  type Presidency } from '../game/president.mjs';

export interface PresidentHooks {
  getCounty: () => { code: number; name: string; region: string } | null;
  onScene: (place: 'statehouse' | 'parliament' | 'county') => void;
  toast: (msg: string) => void;
  fanfare: () => void;
  onCountyFunded?: (county: { code: number; name: string; region: string }) => void;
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
  let quarterSummary: { summary: string; events: string[]; passed?: boolean; bill?: string } | null = null;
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
    const info = body(county);
    root.innerHTML = `
    <div class="pres-top">
      <div class="pres-title">STATE HOUSE <span>President · Year ${year}, quarter ${q} of 20</span></div>
      <div class="pres-approval"><strong>${st.approval.toFixed(0)}%</strong><span>of the country approves</span>${bar(st.approval, st.approval >= 50 ? '#2ea36a' : st.approval >= 35 ? '#f5b301' : '#e5484d')}</div>
      <div class="pres-ap" aria-label="${st.ap} move${st.ap === 1 ? '' : 's'} left this quarter">${'●'.repeat(st.ap)}${'○'.repeat(3 - st.ap)}<span>move${st.ap === 1 ? '' : 's'} left</span></div>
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
    </div>
    ${info ? `<div class="pres-body" aria-label="Briefing">${info}</div>` : ''}
    <div class="pres-dock">
      <nav class="pres-tabs" aria-label="President Simulator">
        ${(['govern','resources','security','services','cabinet','parliament','counties','people'] as const).map(t =>
          `<button data-tab="${t}" class="${tab === t ? 'is-on' : ''}">${{ govern:'Govern',resources:'Resources',security:'Security',services:'Services',cabinet:'Cabinet',parliament:'Parliament',counties:'Counties',people:'The People' }[t]}</button>`).join('')}
      </nav>
      <div class="pres-dock-row">
        <aside class="pres-neema" aria-live="polite">
          <div class="pres-neema-scroll"><strong>Neema's note</strong>
          <p>${esc(headline())}</p>
          ${report.slice(0, 2).map(r => `<p>${esc(r)}</p>`).join('')}</div>
          <button class="pres-new" id="pres-new">Start a new term</button>
        </aside>
        <section class="pres-hand-wrap" aria-label="Decision cards">
          <p class="pres-hand-hint">${st.ap > 0 ? `Your hand — tap a card, or flick it up to play · ${st.ap} move${st.ap === 1 ? '' : 's'} left · scroll for more cards ›` : 'No moves left — close the quarter, Rais.'}</p>
          <span class="pres-hand-fade pres-hand-fade--l" aria-hidden="true"></span>
          <span class="pres-hand-fade pres-hand-fade--r" aria-hidden="true"></span>
          <button class="pres-scroll pres-scroll--l" id="pres-scroll-l" aria-label="Scroll cards left">‹</button>
          <button class="pres-scroll pres-scroll--r" id="pres-scroll-r" aria-label="Scroll cards right">›</button>
          <div class="pres-hand" role="list">${hand(county)}</div>
        </section>
        <button class="pres-end pres-end-card" id="pres-end" ${st.over || st.pendingCrisis ? 'disabled' : ''}>
          <span class="pres-card-stamp">MWISHO</span>
          <strong>${st.quarter >= 20 ? 'Finish the term' : 'End quarter'}</strong>
          <small>${st.quarter >= 20 ? 'Face the voters' : `Open Year ${Math.floor(st.quarter / 4) + 1} Q${(st.quarter % 4) + 1} — let the country answer back`}</small>
        </button>
      </div>
    </div>
    ${quarterSummary ? summaryHtml() : st.pendingCrisis ? crisisHtml() : ''}
    ${!quarterSummary && st.over ? endHtml() : ''}`;
    wire(county);
  }

  /* The bottom hand: every decision is a card you play, not a menu row. */
  function hand(county: ReturnType<PresidentHooks['getCounty']>): string {
    const cats: Record<string, string[]> = {
      govern: ['Economy', 'People', 'Integrity', 'Counties'],
      resources: ['Resources'], security: ['Security'], services: ['Services'],
    };
    if (tab === 'parliament') {
      return `<button class="pres-card pres-play-card" id="pres-whip" role="listitem"
        ${st.ap <= 0 || st.capital < 12 || !st.bill || !!st.pendingCrisis ? 'disabled' : ''}>
        <span class="pres-card-stamp">BUNGE</span><strong>Whip the MPs</strong>
        <small class="pres-card-desc">${st.bill ? `Tea, promises and quiet words for: ${esc(st.bill.title)}` : 'No bill on the order paper.'}</small>
        <span class="pres-card-cost">1 move · 12 capital</span><em>Parliament</em></button>
        <div class="pres-card pres-play-card is-note" role="listitem"><span class="pres-card-stamp">BUNGE</span>
        <strong>${st.seats} of 349 seats</strong><small>Coalition loyalty ${st.cohesion.toFixed(0)}% · capital ${st.capital.toFixed(0)}. The bill votes when the quarter closes.</small>
        <span class="pres-card-cost">Briefing above</span><em>Parliament</em></div>`;
    }
    if (tab === 'counties') {
      const a = ACTIONS.find(x => x.id === 'county-fund')!;
      return cardHtml(a, county) + `<div class="pres-card pres-play-card is-note" role="listitem">
        <span class="pres-card-stamp">KAUNTI</span><strong>Tap a county on the map</strong>
        <small class="pres-card-desc">Peter brings the bus round and the camera flies there — no driving, Rais. ${county ? `You are visiting ${esc(county.name)}.` : 'Pick where to show up.'}</small>
        <span class="pres-card-cost">Free visit</span><em>Counties</em></div>`;
    }
    if (tab === 'cabinet' || tab === 'people') {
      return `<div class="pres-card pres-play-card is-note" role="listitem">
        <span class="pres-card-stamp">${tab === 'cabinet' ? 'BARAZA' : 'WATU'}</span>
        <strong>${tab === 'cabinet' ? 'Hire and fire above' : 'Listen first'}</strong>
        <small class="pres-card-desc">${tab === 'cabinet' ? 'Appoint or fire a CS in the briefing panel — it costs no move, only capital and headlines.' : 'Approval by group and region is in the briefing panel. Play Govern cards to move it.'}</small>
        <span class="pres-card-cost">No move spent</span><em>${tab === 'cabinet' ? 'Cabinet' : 'The People'}</em></div>`;
    }
    return ACTIONS.filter(a => (cats[tab] ?? []).includes(a.cat)).map(a => cardHtml(a, county)).join('');
  }

  function cardHtml(a: (typeof ACTIONS)[number], county: ReturnType<PresidentHooks['getCounty']>): string {
    const treasury = (a.fx as Record<string, number>).treasury ?? 0;
    const cost = treasury < 0 ? `KSh ${Math.abs(treasury)}bn · 1 move`
      : treasury > 0 ? `+KSh ${treasury}bn · 1 move` : '1 move';
    const FX: Record<string, string> = { approval: 'approval', costLiving: 'cost of living',
      unemployment: 'out of work', inflation: 'inflation', debt: 'debt', growth: 'growth',
      shilling: 'KSh per dollar', corruption: 'corruption', media: 'press mood', protest: 'protests',
      capital: 'capital', cohesion: 'coalition loyalty', environment: 'environment' };
    const uses = st.actionUses[a.id] ?? 0, scale = Math.pow(0.72, uses);
    const fx = Object.entries(a.fx as Record<string, number>)
      .filter(([k]) => k !== 'treasury').slice(0, 3)
      .map(([k, v]) => {
        let real = v * scale; // repeat plays diminish
        if (k === 'approval' && real > 0) real *= (104 - st.approval) / 72; // harder to impress when already popular
        const g = (st.groups as Record<string, number>)[k];
        if (g !== undefined && real > 0) real *= (104 - g) / 72;
        const label = FX[k] ?? k.replace(/^(res|sec|sector):/, '');
        return `${label} ${real > 0 ? '+' : ''}${Math.round(real * 10) / 10}`;
      }).join(' · ') + (uses ? ` · repeat: ${Math.round(scale * 100)}% strength` : ' · about, this quarter');
    const needs = a.needsCounty && !county;
    const disabled = st.ap <= 0 || !!st.pendingCrisis || needs;
    return `<button class="pres-card pres-play-card" data-action="${a.id}" role="listitem" ${disabled ? 'disabled' : ''}
      aria-label="Play card: ${esc(a.title)}. ${esc(a.desc)}. ${cost}${needs ? '. Pick a county on the map first' : ''}">
      <span class="pres-card-stamp">${esc(STAMP[a.cat] ?? a.cat.toUpperCase())}</span>
      <strong>${esc(a.title)}</strong>
      <small class="pres-card-desc">${esc(a.desc)}${a.needsCounty ? (county ? ` — in ${esc(county.name)}, where they are waiting` : ' — tap a county on the map first') : ''}</small>
      ${fx ? `<span class="pres-card-fx">${esc(fx)}</span>` : ''}
      <span class="pres-card-cost">${cost}</span><em>${esc(a.cat)}</em></button>`;
  }

  function body(county: ReturnType<PresidentHooks['getCounty']>): string {
    const cards = (_cats: string[]) => ''; // decisions live in the bottom hand now
    const meters = (obj: Record<string, number>, invert = '') =>
      Object.entries(obj).map(([k, v]) =>
        `<p>${k} <strong>${v.toFixed(0)}</strong> ${bar(v, k === invert ? '#e5484d' : '#2ea36a')}</p>`).join('');
    if (tab === 'govern') return '';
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
        <small>Play the Whip card in your hand below.</small></div>` : ''}
      <p class="pres-note">Bills vote at quarter end. Fall below 28% approval with under 175 seats and impeachment stops being a rumour${st.impeach ? ` — the risk is already ${st.impeach}%, and names are being collected` : '.'}</p></div>`;
    if (tab === 'counties') {
      const funded = Object.entries(st.countyProjects);
      return `<div class="pres-panel">
      <p class="pres-voice"><b>Peter, your driver, thermos in hand:</b> "Tap a county, Rais, and I will bring the bus round. Devolution money wins regions; showing up wins hearts."</p>
      <p>Where you are visiting: <strong>${county ? `${esc(county.name)} (${esc(county.region)})` : 'nowhere yet — tap the map'}</strong>
      ${county ? `· Projects you have funded here: ${st.countyProjects[county.code] || 0}` : ''}</p>
      <p class="pres-note">Fund it with the county card in your hand below — and cut the ribbon yourself.</p>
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
  /* End Quarter is its own readable step: what moved, and why, before
     any crisis phone call or final verdict is allowed on screen. */
  function summaryHtml() {
    const q = quarterSummary!;
    const next = st.pendingCrisis ? 'Now face the crisis'
      : st.over ? 'See the final verdict' : 'Open the next quarter';
    return `<div class="pres-summary-wrap"><div class="pres-summary" role="dialog" aria-modal="true" aria-labelledby="pres-summary-title">
      <p class="pres-summary-kicker">Neema's quarter report</p>
      <h2 id="pres-summary-title">The quarter, in plain words</h2>
      <p class="pres-summary-lead">${esc(q.summary)}</p>
      ${q.bill ? `<p class="pres-summary-bill"><strong>Parliament:</strong> ${esc(q.bill)} — ${q.passed ? 'passed into law.' : 'defeated; MPs rebelled.'}</p>` : ''}
      ${q.events.length ? `<ul class="pres-summary-events">${q.events.map(e => `<li>${esc(e.trim())}</li>`).join('')}</ul>`
        : '<p>A quiet quarter — the kind presidents pray for and journalists dread.</p>'}
      <button id="pres-summary-next">${next}</button>
    </div></div>`;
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
      <button id="pres-campaign">Back to the title screen</button></div>`;
  }
  function wire(county: ReturnType<PresidentHooks['getCounty']>) {
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b => b.onclick = () => {
      tab = b.dataset.tab as typeof tab;
      hooks.onScene(tab === 'parliament' ? 'parliament' : tab === 'counties' ? 'county' : 'statehouse');
      render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b => {
      let startY = 0, startX = 0, flicked = false;
      b.addEventListener('pointerdown', e => { startY = e.clientY; startX = e.clientX; flicked = false; });
      b.addEventListener('pointermove', e => {
        if (!startY || b.disabled) return;
        const dy = e.clientY - startY, dx = e.clientX - startX;
        if (dy < -14) b.style.transform = `translate(${dx * 0.35}px, ${dy}px) rotate(${dx * 0.03}deg)`;
      });
      b.addEventListener('pointerup', e => {
        const dy = e.clientY - startY; startY = 0; b.style.transform = '';
        if (dy < -56 && !b.disabled) { flicked = true; play(b); }
      });
      b.addEventListener('pointercancel', () => { startY = 0; b.style.transform = ''; });
      const play = (btn: HTMLButtonElement) => {
        const r = applyAction(st, btn.dataset.action!, county);
        hooks.toast(r.msg);
        if (r.ok && btn.dataset.action === 'county-fund' && county) {
          hooks.onCountyFunded?.(county);
          report = [`${county.name}: project #${st.countyProjects[county.code] ?? 1} funded — the baraza heard it from you first, and ${county.region} approval is up.`, ...report];
        }
        if (r.ok) hooks.fanfare(); render();
      };
      b.onclick = () => { if (!flicked) play(b); flicked = false; };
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
    const summaryNext = root.querySelector<HTMLButtonElement>('#pres-summary-next');
    if (summaryNext) { summaryNext.onclick = () => { quarterSummary = null; render(); };
      summaryNext.focus(); }
    const handEl = root.querySelector<HTMLElement>('.pres-hand');
    root.querySelector('#pres-scroll-l')?.addEventListener('click', () => handEl?.scrollBy({ left: -360, behavior: 'smooth' }));
    root.querySelector('#pres-scroll-r')?.addEventListener('click', () => handEl?.scrollBy({ left: 360, behavior: 'smooth' }));
    const whip = root.querySelector<HTMLButtonElement>('#pres-whip');
    if (whip) whip.onclick = () => { hooks.toast(whipBill(st).msg); render(); };
    const end = root.querySelector<HTMLButtonElement>('#pres-end');
    if (end) end.onclick = () => {
      const r = endQuarter(st);
      quarterSummary = { summary: r.summary ?? 'The quarter closed without a headline.',
        events: r.events, passed: r.passed, bill: r.bill };
      report = [r.summary, ...r.events].filter(Boolean).length ? [r.summary, ...r.events].filter(Boolean) as string[] : ['A quiet quarter — the kind presidents pray for and journalists dread.'];
      if (r.passed) hooks.fanfare();
      hooks.onScene(st.pendingCrisis ? 'statehouse' : tab === 'parliament' ? 'parliament' : 'statehouse');
      render();
    };
    const again = root.querySelector<HTMLButtonElement>('#pres-again');
    if (again) again.onclick = () => { quarterSummary = null; st = createPresidency(Date.now() % 100000); report = ['Advisor Wanjiku, new diary in hand: "Another term. The country gave you time — spend it better than the last lot."']; render(); };
    const camp = root.querySelector<HTMLButtonElement>('#pres-campaign');
    if (camp) camp.onclick = () => location.reload();
    const nw = root.querySelector<HTMLButtonElement>('#pres-new');
    if (nw) nw.onclick = () => {
      if (confirm('Hand back the keys and start a brand-new five-year term? The saved one will be replaced.')) {
        quarterSummary = null; st = createPresidency(Date.now() % 100000);
        report = ['A fresh oath, a clean desk, twenty quarters. Make Kenya proud — or at least make the front page for the right reasons.']; render();
      }
    };
  }
  render();
  return { refresh: render };
}
