/* Palhares Review Studio · app */
(function () {
  'use strict';
  const CFG = window.PRS_CONFIG, I18N = window.PRS_I18N, ML = window.ManaLabFile, PDF = window.PRS_PDF;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VERDICTS = [['!!', 'Excellent'], ['!', 'Good'], ['?!', 'Inaccuracy'], ['?', 'Mistake'], ['??', 'Blunder']];
  const MV = [['ok', '✓ Correct'], ['close', '~ Close call'], ['wrong', '✕ Wrong']];
  const SECT = ['Order', 'Verdict', 'Mulligans', 'Key moments', 'Sideboarding', 'Action plan', 'Closing note'];

  /* ---------------- storage (IndexedDB, this browser only) ---------------- */
  const DB = {
    db: null, mem: new Map(),
    open() {
      return new Promise(res => {
        try {
          const rq = indexedDB.open('palhares-review-studio', 1);
          rq.onupgradeneeded = () => rq.result.createObjectStore('reviews', { keyPath: 'id' });
          rq.onsuccess = () => { this.db = rq.result; res(true); };
          rq.onerror = () => res(false);
        } catch (e) { res(false); }
      });
    },
    tx(mode) { return this.db.transaction('reviews', mode).objectStore('reviews'); },
    all() {
      if (!this.db) return Promise.resolve([...this.mem.values()]);
      return new Promise(res => { const r = this.tx('readonly').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
    },
    put(v) {
      if (!this.db) { this.mem.set(v.id, v); return Promise.resolve(); }
      return new Promise(res => { const r = this.tx('readwrite').put(v); r.onsuccess = r.onerror = () => res(); });
    },
    del(id) {
      if (!this.db) { this.mem.delete(id); return Promise.resolve(); }
      return new Promise(res => { const r = this.tx('readwrite').delete(id); r.onsuccess = r.onerror = () => res(); });
    }
  };

  let reviews = [], cur = null, view = 'list', saveT = null, pending = null;
  const saveSoon = () => { if (!cur) return; cur.updated = new Date().toISOString(); clearTimeout(saveT); saveT = setTimeout(() => DB.put(cur), 350); };
  const getP = p => p.split('.').reduce((o, k) => o == null ? o : o[k], cur);
  function setP(p, v) { const ks = p.split('.'); let o = cur; for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = {}; o = o[ks[i]]; } o[ks[ks.length - 1]] = v; saveSoon(); }

  function blankReview(m) {
    return { grade: '', headline: '', summary: '', answer: '', take: ['', '', ''], mulls: m.games.map(() => ({ v: '', c: '' })), moments: [], gameNotes: {}, sbC: '', plan: [{ t: '', w: '', d: '' }], well: ['', '', ''], note: '' };
  }
  function newRecord(m) {
    const now = new Date().toISOString();
    return {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: now, updated: now, status: 'draft',
      order: { buyer: '', id: '', question: '', lang: CFG.defaultLanguage || 'en' },
      match: m, review: blankReview(m),
      opts: { hideOpp: true, boards: true, shots: true, cta: !!CFG.ctaByDefault, code: CFG.defaultCode || '', coach: CFG.coach },
      ui: { g: 0 }
    };
  }

  /* ---------------- media (optional files in assets/) ---------------- */
  function probe(url) { return new Promise(r => { if (!url) return r(null); const i = new Image(); i.onload = () => r(url); i.onerror = () => r(null); i.src = url; }); }
  async function loadMedia() {
    const m = CFG.media || {};
    const [a, b, c] = await Promise.all([probe(m.academyLogo), probe(m.manalabLogo), probe(m.signature)]);
    window.PRS_MEDIA = { academyLogo: a, manalabLogo: b, signature: c };
    if (a) { const h = $('#hdrLogo'); h.classList.add('img'); h.innerHTML = `<img src="${esc(a)}" alt="${esc(CFG.academy)} logo">`; }
  }

  /* ---------------- helpers ---------------- */
  const score = m => `${m.score[0]}–${m.score[1]}`;
  const startTxt = g => g.start === 'play' ? 'First' : g.start === 'draw' ? 'Second' : '—';
  const resTxt = g => g.result === 'win' ? 'Won' : g.result === 'loss' ? 'Lost' : g.result === 'draw' ? 'Draw' : '—';
  const handTxt = g => g.mulligans ? `Mull to ${7 - g.mulligans}` : 'Kept 7';
  const chips = (names, dim) => ML.group(names).map(([n, c]) => `<span class="chip${dim ? ' dim' : ''}">${c > 1 ? c + '× ' : ''}${esc(n)}</span>`).join('');
  const chipsG = pairs => pairs.map(([n, c]) => `<span class="chip">${c > 1 ? c + '× ' : ''}${esc(n)}</span>`).join('');
  const fmt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  function seg(path, opts, curv, extra) { return `<div class="seg" role="group"${extra || ''}>${opts.map(o => `<button type="button" data-set="${esc(path)}" data-val="${esc(o[0])}" aria-pressed="${String(o[0]) === String(curv)}">${o[1]}</button>`).join('')}</div>`; }
  function snapOf(g, t) { const s = g.snaps[t]; return s ? (s.end || s.combat) : null; }

  function progress(rv) {
    const r = rv.review, m = rv.match;
    const s = [
      !!(rv.order.buyer && rv.order.id),
      !!(r.grade && r.headline && r.summary),
      m.games.every((g, i) => r.mulls[i] && r.mulls[i].v),
      r.moments.length > 0 && r.moments.every(x => x.v),
      m.games.length < 2 || !!r.sbC,
      r.plan.some(p => p.t && p.d),
      !!r.note
    ];
    return { s, done: s.filter(Boolean).length, total: s.length };
  }
  function statusOf(rv) { return rv.status === 'delivered' ? 'delivered' : progress(rv).done === SECT.length ? 'ready' : 'draft'; }

  /* ---------------- navigation ---------------- */
  function nav() {
    const items = [['list', 'Reviews']];
    if (cur) items.push(['editor', 'Editor'], ['gen', 'Generate PDF']);
    $('#topnav').innerHTML = items.map(([v, l]) => `<button class="${v === view ? 'b1' : 'b2'}" data-go="${v}" ${v === view ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  }
  function show(v) {
    if (v !== 'list' && !cur) v = 'list';
    view = v;
    ['list', 'editor', 'gen'].forEach(x => $('#v-' + x).classList.toggle('hide', x !== v));
    nav();
    if (v === 'list') renderList();
    if (v === 'editor') renderEditor();
    if (v === 'gen') renderGen();
    window.scrollTo(0, 0);
  }

  /* ---------------- list ---------------- */
  async function renderList() {
    reviews = (await DB.all()).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
    $('#emptyList').classList.toggle('hide', reviews.length > 0);
    $('#ordersWrap').classList.toggle('hide', reviews.length === 0);
    const days = CFG.deliveryDays || 3;
    $('#orders').innerHTML = reviews.map(rv => {
      const st = statusOf(rv), p = progress(rv);
      const due = new Date(new Date(rv.created).getTime() + days * 864e5);
      const late = st !== 'delivered' && due < new Date();
      const m = rv.match;
      return `<tr>
        <th scope="row" style="font-weight:500">${esc(rv.order.buyer || 'No name yet')}</th>
        <td class="mono" style="color:var(--ink2)">${esc(rv.order.id || '—')}</td>
        <td>${esc(m.deck)} <span style="color:var(--ink3)">vs</span> ${esc(m.opp)}<div class="muted">${esc([m.format, m.event, m.platform].filter(Boolean).join(' · '))} · ${esc(fmt(m.date))}</div></td>
        <td class="mono">${score(m)}</td>
        <td style="${late ? 'color:var(--gold)' : ''}">${st === 'delivered' ? 'Sent' : esc(fmt(due.toISOString())) + (late ? ' · late' : '')}</td>
        <td class="st-${st}">${st === 'delivered' ? 'Delivered' : st === 'ready' ? 'Ready' : `In progress · ${p.done}/${p.total}`}</td>
        <td style="text-align:right;white-space:nowrap"><button class="b1" data-open="${esc(rv.id)}" style="min-height:38px;padding:8px 14px">Open</button> <button class="b3 danger" data-del="${esc(rv.id)}">Delete</button></td></tr>`;
    }).join('');
  }

  async function loadFile(f) {
    const msg = $('#loadMsg'); const pick = $('#pickMatch');
    pick.classList.add('hide'); msg.className = 'msg ok'; msg.textContent = 'Reading ' + f.name + '…';
    try {
      const ms = await ML.parse(await f.arrayBuffer());
      msg.classList.add('hide');
      if (ms.length === 1) return startFrom(ms[0]);
      pick.classList.remove('hide');
      pending = ms;
      pick.innerHTML = `<h2 style="font-size:20px">This file has ${ms.length} matches. Which one is the review for?</h2>` +
        ms.map((m, i) => `<button class="b2" data-pick="${i}" style="justify-content:flex-start;text-align:left">${esc(m.deck)} vs ${esc(m.opp)} · ${score(m)} · ${esc(fmt(m.date))}</button>`).join('');
    } catch (e) {
      msg.className = 'msg';
      msg.textContent = e && e.message === 'browser'
        ? 'This browser can’t open compressed files. Use an up-to-date Chrome, Edge, Firefox or Safari.'
        : 'This doesn’t look like a .manalab match file. Ask the buyer to export the match again from ManaLab and send the .manalab file.';
    }
  }
  async function startFrom(m) {
    const dup = reviews.find(r => r.match && r.match.key === m.key && r.status !== 'delivered');
    if (dup) {
      const ok = await ask('This match already has a review', `There's an open review of this match${dup.order.buyer ? ' for ' + dup.order.buyer : ''}. Open it instead of starting another one?`, 'Open it', 'Start a new one');
      if (ok) { cur = dup; return show('editor'); }
    }
    cur = newRecord(m); await DB.put(cur); show('editor');
  }

  /* ---------------- editor ---------------- */
  function renderAside() {
    const m = cur.match;
    const cols = m.oppColors ? ` <span class="muted mono">${esc(m.oppColors)}</span>` : '';
    $('#matchCard').innerHTML = `
      <span class="muted" style="letter-spacing:.06em">From the .manalab file${m.app ? ' · ManaLab ' + esc(m.app) : ''}</span>
      <div><div style="font-family:Cinzel,serif;font-size:19px;font-weight:600">${esc(m.deck)}</div><div style="color:var(--ink2)">vs ${esc(m.opp)}${cols}</div>
      <div class="muted">${esc([m.format, m.event, m.bo === 3 ? 'BO3' : 'BO1', m.platform].filter(Boolean).join(' · '))}</div>
      <div class="muted">${esc(fmt(m.date))} · Player: ${esc(m.player || '—')}${m.oppName ? ' · Opponent: ' + esc(m.oppName) : ''}</div></div>
      <div style="display:flex;align-items:center;gap:12px"><span style="font-family:Cinzel,serif;font-size:30px;font-weight:600">${score(m)}</span><span style="color:${m.matchResult === 'loss' ? 'var(--loss)' : 'var(--ink2)'}">${m.matchResult === 'win' ? 'Match won' : m.matchResult === 'loss' ? 'Match lost' : ''}${m.complete ? '' : ' · unfinished'}</span></div>
      <table class="gt"><thead><tr><th>G</th><th>Start</th><th>Hand</th><th>Result</th></tr></thead><tbody>
      ${m.games.map(g => `<tr><td class="mono">${g.n}</td><td>${startTxt(g)}</td><td>${handTxt(g)}</td><td style="color:${g.result === 'loss' ? 'var(--loss)' : 'inherit'}">${resTxt(g)}${g.turns ? ' · T' + g.turns : ''}${g.lives ? `<div class="muted">${g.lives.you}–${g.lives.opp} life</div>` : ''}</td></tr>`).join('')}</tbody></table>
      ${m.deckList ? `<details class="dl"><summary>Decklist (${m.deckList.main.reduce((a, x) => a + x[1], 0)} + ${m.deckList.side.reduce((a, x) => a + x[1], 0)})</summary><div class="dlist">${m.deckList.main.map(([n, c]) => `<div>${c} ${esc(n)}</div>`).join('')}</div><div class="muted" style="margin-top:8px">Sideboard</div><div class="dlist">${m.deckList.side.map(([n, c]) => `<div>${c} ${esc(n)}</div>`).join('')}</div></details>` : ''}
      <details class="dl"><summary>Opponent's cards seen</summary>${m.games.map(g => `<div style="margin-top:8px"><div class="muted">Game ${g.n}</div>${chips(g.oppCards)}</div>`).join('')}</details>
      ${m.games.some(g => g.notes.length) ? `<details class="dl" open><summary>Player's notes</summary>${m.games.filter(g => g.notes.length).map(g => `<p style="margin:6px 0;font-size:14px"><b>G${g.n}:</b> ${esc(g.notes.join(' · '))}</p>`).join('')}</details>` : ''}`;
    renderProg();
  }
  function renderProg() {
    const p = progress(cur);
    $('#prog').innerHTML = `<div style="padding:6px 10px 10px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between" class="muted"><span>Review progress</span><span class="mono">${p.done} / ${p.total}</span></div><div class="bar"><i style="width:${p.done / p.total * 100}%"></i></div></div>` +
      SECT.map((n, i) => `<a href="#s${i}" class="${p.s[i] ? '' : 'todo'}">${i} · ${n}<span>${p.s[i] ? '✓' : 'To do'}</span></a>`).join('');
  }

  function autoWhat(g, turn, lang) {
    const T = g.replay.find(x => x.t === turn);
    if (!T) return '';
    const own = T.who === 'yo';
    const lines = T.lines.filter(l => !/^vida /.test(l) && !/ daño: /.test(l) && !/ roba: /.test(l) && (own ? ML.mine(l) : !ML.mine(l)));
    const uniq = [...new Set(lines.map(l => ML.line(l, lang)))];
    return uniq.slice(0, 4).join('. ') + (uniq.length ? '.' : '');
  }

  function momentCard(x, idx, g) {
    const s = snapOf(g, x.t);
    const side = (lbl, life, z, extra) => `<div><b>${lbl}</b> · ${life != null ? life : '?'} life · ${z.lands} lands<div style="margin-top:4px">${z.perms.length ? chipsG(z.perms) : '<span class="muted">no permanents</span>'}</div>${extra || ''}</div>`;
    return `<article class="mo" id="mo-${idx}">
      <div class="mh"><b class="mono">Turn ${x.t} · ${x.who === 'yo' ? 'your turn' : 'opponent’s turn'}${s ? ` · ${s.life.you}–${s.life.opp} life` : ''}</b>
      <button class="b3 danger" data-rmmo="${idx}">Remove</button></div>
      <label class="lb">What happened<textarea class="in" rows="2" data-k="review.moments.${idx}.what" maxlength="240">${esc(x.what)}</textarea></label>
      <div class="lb">Verdict${seg('review.moments.' + idx + '.v', VERDICTS.map(v => [v[0], `<b class="mono">${esc(v[0])}</b> ${v[1]}`]), x.v)}</div>
      <label class="lb">${x.v === '!' || x.v === '!!' ? 'Why it worked' : 'Better line'}<textarea class="in" rows="3" data-k="review.moments.${idx}.better" maxlength="500">${esc(x.better)}</textarea></label>
      ${s ? `<div class="snap">${side('You', s.life.you, s.you, s.hand.length ? `<div style="margin-top:6px"><span class="muted">In hand:</span> ${chipsG(s.hand)}</div>` : '')}${side('Opponent', s.life.opp, s.opp, s.oppHand != null ? `<div class="muted" style="margin-top:6px">${s.oppHand} cards in hand</div>` : '')}</div>
      <label class="tg"><input type="checkbox" data-k="review.moments.${idx}.board" ${x.board !== false ? 'checked' : ''}>Show this board in the PDF</label>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
        <label class="shot" title="Add an image">${x.img ? `<img src="${esc(x.img)}" alt="Image for turn ${x.t}">` : 'Add an image<br>(optional screenshot)'}<input type="file" accept="image/png,image/jpeg,image/webp" class="hide" data-img="${idx}"></label>
        ${x.img ? `<button class="b3" data-rmimg="${idx}">Remove image</button>` : ''}
      </div></article>`;
  }

  function renderEditor() {
    const m = cur.match, r = cur.review, lang = cur.order.lang;
    while (r.mulls.length < m.games.length) r.mulls.push({ v: '', c: '' });
    renderAside();
    const gi = Math.min(cur.ui.g || 0, m.games.length - 1);
    const g = m.games[gi];
    const marked = new Set(r.moments.filter(x => +x.g === gi).map(x => x.t));
    const moms = r.moments.map((x, i) => ({ x, i })).filter(o => +o.x.g === gi).sort((a, b) => a.x.t - b.x.t);
    const langOpts = Object.keys(I18N).map(k => `<option value="${k}" ${k === lang ? 'selected' : ''}>${esc(I18N[k].langName)}</option>`).join('');

    $('#edCol').innerHTML = `
<section id="s0" class="card" style="display:flex;flex-direction:column;gap:14px"><h2 style="font-size:22px">0 · Order</h2>
<div class="row"><label class="lb">Buyer name<input class="in" data-k="order.buyer" value="${esc(cur.order.buyer)}" maxlength="60"></label>
<label class="lb">Metafy order<input class="in mono" data-k="order.id" value="${esc(cur.order.id)}" maxlength="40"></label>
<label class="lb">Report language<select class="in" data-k="order.lang">${langOpts}</select></label></div>
<label class="lb">Buyer's question (optional, shown on the cover)<textarea class="in" rows="2" data-k="order.question" maxlength="240">${esc(cur.order.question)}</textarea></label>
</section>

<section id="s1" class="card" style="display:flex;flex-direction:column;gap:16px"><h2 style="font-size:22px">1 · Overall verdict</h2>
<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-end"><div class="lb">Play grade${seg('review.grade', [['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D']], r.grade)}</div>
<label class="lb" style="flex:1 1 300px">Headline (cover, one line)<input class="in" data-k="review.headline" value="${esc(r.headline)}" maxlength="110"></label></div>
<label class="lb">Summary<textarea class="in" rows="5" data-k="review.summary" maxlength="560">${esc(r.summary)}</textarea></label>
${cur.order.question ? `<label class="lb">Short answer to the buyer's question (cover)<textarea class="in" rows="2" data-k="review.answer" maxlength="220">${esc(r.answer)}</textarea></label>` : ''}
<div class="lb">Top 3 takeaways (cover)${r.take.map((t, i) => `<div style="display:flex;gap:10px;align-items:center"><span class="num">${i + 1}</span><input class="in" data-k="review.take.${i}" value="${esc(t)}" maxlength="110" aria-label="Takeaway ${i + 1}"></div>`).join('')}</div>
</section>

<section id="s2" class="card" style="display:flex;flex-direction:column;gap:14px"><h2 style="font-size:22px">2 · Mulligans</h2>
${m.games.map((gg, i) => `<div class="box"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center"><b>Game ${gg.n} · ${startTxt(gg)} · ${handTxt(gg)}</b>${seg('review.mulls.' + i + '.v', MV, r.mulls[i].v)}</div>
${gg.hands.slice(0, -1).map((h, k) => `<div><span class="muted">Hand ${k + 1}, sent back:</span><br>${chips(h, true)}</div>`).join('')}
<div><span class="muted">${gg.mulligans ? 'Kept after ' + gg.mulligans + ' mulligan' + (gg.mulligans > 1 ? 's' : '') : 'Kept'}:</span><br>${chips(gg.kept)}</div>
${gg.bottomed.length ? `<div><span class="muted">Put on the bottom:</span><br>${chips(gg.bottomed, true)}</div>` : ''}
<label class="lb">Your comment<textarea class="in" rows="2" data-k="review.mulls.${i}.c" maxlength="400">${esc(r.mulls[i].c)}</textarea></label></div>`).join('')}
</section>

<section id="s3" class="card" style="display:flex;flex-direction:column;gap:16px">
<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center"><h2 style="font-size:22px">3 · Replay and key moments</h2>
${seg('ui.g', m.games.map((x, i) => [i, `Game ${x.n} · ${resTxt(x)} · ${r.moments.filter(y => +y.g === i).length}`]), gi)}</div>
<p class="muted" style="margin:0">Read the game turn by turn and press “Key moment” on the turns that matter. The board at the end of that turn comes from the file.</p>
<div class="rp">
<div class="turns" aria-label="Replay of game ${g.n}">
${g.replay.length ? g.replay.map(T => { const s = snapOf(g, T.t); return `<div class="tn ${marked.has(T.t) ? 'marked' : ''}"><div class="th"><b>T${T.t} · ${T.who === 'yo' ? 'You' : 'Opponent'}${s ? ` <span class="muted">${s.life.you}–${s.life.opp}</span>` : ''}</b><button class="mk" data-mark="${T.t}" data-who="${T.who}">${marked.has(T.t) ? '★ Marked' : 'Key moment'}</button></div>
<ul>${T.lines.map(l => `<li class="${ML.mine(l) ? 'me' : ''}">${esc(ML.line(l, 'en'))}</li>`).join('') || '<li>Nothing recorded</li>'}</ul></div>`; }).join('') : '<div class="tn"><span class="muted">This game has no replay in the file.</span></div>'}
</div>
<div class="moms">
${moms.length ? moms.map(o => momentCard(o.x, o.i, g)).join('') : `<div class="box"><b>No key moment in game ${g.n} yet.</b><span class="muted">Mark one in the replay, add one by hand, or say why there isn't one.</span>
<label class="lb">Note for this game (optional)<input class="in" data-k="review.gameNotes.${gi}" value="${esc((r.gameNotes || {})[gi] || '')}" maxlength="200"></label></div>`}
<button class="b2" data-addmo="1" style="align-self:flex-start;border-style:dashed">+ Add a moment by hand</button>
</div></div>
</section>

<section id="s4" class="card" style="display:flex;flex-direction:column;gap:14px"><h2 style="font-size:22px">4 · Sideboarding</h2>
${m.games.length > 1 ? m.games.slice(1).map(gg => `<div class="box"><b>Before game ${gg.n}</b>${gg.sbIn.length || gg.sbOut.length ? `<div class="row"><div><span class="muted">In</span><br>${chips(gg.sbIn)}</div><div><span class="muted">Out</span><br>${chips(gg.sbOut, true)}</div></div>` : '<span class="muted">No changes</span>'}</div>`).join('') +
`<label class="lb">Your comment<textarea class="in" rows="3" data-k="review.sbC" maxlength="400">${esc(r.sbC)}</textarea></label>` : '<p class="muted" style="margin:0">Best of one: nothing to review here.</p>'}
</section>

<section id="s5" class="card" style="display:flex;flex-direction:column;gap:14px"><h2 style="font-size:22px">5 · Action plan</h2>
${r.plan.map((p, i) => `<div class="box"><div style="display:flex;justify-content:space-between;align-items:center"><span style="font-family:Cinzel,serif;color:var(--gold)">Priority ${i + 1}</span>${r.plan.length > 1 ? `<button class="b3" data-rmplan="${i}">Remove</button>` : ''}</div>
<label class="lb">What to work on<input class="in" data-k="review.plan.${i}.t" value="${esc(p.t)}" maxlength="70"></label>
<label class="lb">Why<input class="in" data-k="review.plan.${i}.w" value="${esc(p.w)}" maxlength="120"></label>
<label class="lb">How to practise it<textarea class="in" rows="2" data-k="review.plan.${i}.d" maxlength="280">${esc(p.d)}</textarea></label></div>`).join('')}
${r.plan.length < 3 ? '<button class="b2" data-addplan="1" style="align-self:flex-start;border-style:dashed">+ Add priority (up to 3)</button>' : ''}
</section>

<section id="s6" class="card" style="display:flex;flex-direction:column;gap:14px"><h2 style="font-size:22px">6 · What went well &amp; closing note</h2>
<div class="lb">What the player did well${r.well.map((t, i) => `<input class="in" data-k="review.well.${i}" value="${esc(t)}" maxlength="120" aria-label="Did well ${i + 1}">`).join('')}</div>
<label class="lb">Closing note (signed)<textarea class="in" rows="4" data-k="review.note" maxlength="520">${esc(r.note)}</textarea></label>
</section>
<div style="display:flex;flex-wrap:wrap;gap:12px"><button class="b1" data-go="gen">Generate PDF</button><button class="b2" data-go="list">Back to reviews</button></div>`;
  }

  /* ---------------- generate ---------------- */
  function fname() { return ('Palhares-Review-' + (cur.order.id || cur.order.buyer || 'match')).replace(/[^\w.-]+/g, '-').replace(/-+/g, '-') + '.pdf'; }
  function renderGen() {
    const p = progress(cur), r = cur.review, m = cur.match;
    $('#langSel').innerHTML = Object.keys(I18N).map(k => `<option value="${k}">${esc(I18N[k].langName)}</option>`).join('');
    document.querySelectorAll('#v-gen [data-k]').forEach(el => { const v = getP(el.dataset.k); if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? ''; });
    $('#fname').value = fname();
    $('#codeRow').classList.toggle('hide', !cur.opts.cta);
    const miss = m.games.filter((g, i) => !r.moments.some(x => +x.g === i) && !(r.gameNotes || {})[i]).map(g => g.n);
    $('#checks').innerHTML = SECT.map((n, i) => `<div class="chk ${p.s[i] ? '' : 'warn'}"><span aria-hidden="true" style="width:18px">${p.s[i] ? '✓' : '!'}</span><span>${p.s[i] ? n : n + ': not finished'} ${p.s[i] ? '' : `<a href="#" data-jump="s${i}" style="color:var(--gold)">Go</a>`}</span></div>`).join('') +
      (miss.length ? `<div class="chk warn"><span aria-hidden="true" style="width:18px">!</span><span>Game ${miss.join(', ')}: no key moment and no note.</span></div>` : '');
    $('#genState').classList.add('hide');
    $('#markDone').textContent = cur.status === 'delivered' ? 'Delivered ✓ (undo)' : 'Mark as delivered';
    preview();
  }
  let prevT = null;
  function preview() {
    clearTimeout(prevT);
    prevT = setTimeout(() => {
      const host = $('#stage');
      const pages = PDF.build(cur, host);
      const pv = $('#preview');
      pv.innerHTML = `<div class="muted">${pages.length} pages · A4 · preview</div>`;
      pages.forEach((pg, i) => { const w = document.createElement('div'); w.className = 'pw'; w.setAttribute('aria-label', 'Page ' + (i + 1)); w.appendChild(pg); pv.appendChild(w); });
      host.innerHTML = '';
      fit();
    }, 120);
  }
  function fit() { document.querySelectorAll('.pw').forEach(w => { const s = w.clientWidth / 794; w.firstElementChild.style.transform = `scale(${s})`; w.style.height = (1123 * s) + 'px'; }); }
  new ResizeObserver(() => { if (view === 'gen') fit(); }).observe(document.body);

  async function saveBlob(blob, name) {
    try {
      if (window.claude && typeof window.claude.use === 'function') {
        const d = await window.claude.use('downloads');
        if (d) { await d.save({ filename: name, data: blob }); return 'saved'; }
      }
    } catch (e) { if (e && e.code === 'declined') return 'declined'; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'saved';
  }
  async function generate() {
    const btn = $('#genBtn'), st = $('#genState'), bar = $('#genBar'), tx = $('#genTxt');
    btn.disabled = true; st.classList.remove('hide'); bar.style.width = '0'; tx.textContent = 'Preparing the pages…';
    const host = $('#stage');
    try {
      await document.fonts.ready;
      const pages = PDF.build(cur, host);
      const blob = await PDF.toPdf(pages, (i, n) => { tx.textContent = i < n ? `Drawing page ${i + 1} of ${n}…` : 'Finishing…'; bar.style.width = (i / n * 100) + '%'; });
      const name = ($('#fname').value.trim() || fname()).replace(/\.pdf$/i, '') + '.pdf';
      tx.textContent = 'Saving ' + name + '…';
      const res = await saveBlob(blob, name);
      tx.textContent = res === 'declined' ? 'Download cancelled.' : `Done: ${name} (${Math.round(blob.size / 1024)} KB).`;
      if (cur.status !== 'delivered') { cur.status = 'draft'; saveSoon(); }
    } catch (e) {
      console.error(e);
      tx.textContent = 'The PDF couldn’t be made. Try again; if it keeps failing, use “Print or save as PDF”.';
    } finally { host.innerHTML = ''; btn.disabled = false; }
  }
  async function doPrint() {
    await document.fonts.ready;
    const root = $('#printRoot');
    const pages = PDF.build(cur, $('#stage'));
    root.innerHTML = ''; pages.forEach(pg => root.appendChild(pg));
    const imgs = [...root.querySelectorAll('img')].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })).filter(Boolean);
    await Promise.all(imgs);
    try { window.print(); } catch (e) { /* blocked */ }
    setTimeout(() => { root.innerHTML = ''; }, 1000);
  }

  /* ---------------- dialogs ---------------- */
  function ask(title, text, yes, no) {
    return new Promise(res => {
      $('#modal-h').textContent = title; $('#modal-p').textContent = text;
      $('#modalYes').textContent = yes || 'OK'; $('#modalNo').textContent = no || 'Cancel';
      $('#modal').classList.remove('hide'); $('#modalYes').focus();
      const done = v => { $('#modal').classList.add('hide'); $('#modalYes').onclick = $('#modalNo').onclick = null; res(v); };
      $('#modalYes').onclick = () => done(true); $('#modalNo').onclick = () => done(false);
    });
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', async e => {
    const t = e.target.closest('button,a[data-jump],a[href^="#s"]');
    if (!t) return;
    const d = t.dataset;
    if (t.matches('a[href^="#s"]') && view === 'editor') return;
    if (d.jump) { e.preventDefault(); show('editor'); setTimeout(() => { const el = document.getElementById(d.jump); el && el.scrollIntoView(); }, 50); return; }
    if (d.go) return show(d.go);
    if (d.open) { cur = reviews.find(r => r.id === d.open); cur.ui = cur.ui || { g: 0 }; return show('editor'); }
    if (d.del) {
      const rv = reviews.find(r => r.id === d.del);
      if (await ask('Delete this review?', `${rv.order.buyer || 'This review'} (${rv.match.deck} vs ${rv.match.opp}) will be removed from this computer. This can’t be undone.`, 'Delete', 'Cancel')) {
        await DB.del(d.del); if (cur && cur.id === d.del) cur = null; renderList(); nav();
      }
      return;
    }
    if (d.pick != null && pending) { const m = pending[+d.pick]; pending = null; $('#pickMatch').classList.add('hide'); return startFrom(m); }
    if (d.set) {
      let v = d.val; if (d.set === 'ui.g') v = +v;
      if (getP(d.set) === v && d.set !== 'ui.g') v = '';
      setP(d.set, v); renderEditor(); return;
    }
    if (d.mark) {
      const gi = cur.ui.g || 0, tt = +d.mark, r = cur.review;
      const ex = r.moments.findIndex(x => +x.g === gi && x.t === tt);
      if (ex >= 0) { renderEditor(); setTimeout(() => { const el = document.getElementById('mo-' + ex); el && el.scrollIntoView({ block: 'center' }); }, 30); return; }
      const g = cur.match.games[gi];
      r.moments.push({ g: gi, t: tt, who: d.who, v: '', what: autoWhat(g, tt, cur.order.lang), better: '', img: '', board: true });
      saveSoon(); renderEditor();
      const idx = r.moments.length - 1;
      setTimeout(() => { const el = document.getElementById('mo-' + idx); el && el.scrollIntoView({ block: 'center' }); }, 30);
      return;
    }
    if (d.addmo) {
      const gi = cur.ui.g || 0, g = cur.match.games[gi];
      const used = new Set(cur.review.moments.filter(x => +x.g === gi).map(x => x.t));
      let tt = 1; while (used.has(tt)) tt++;
      const T = g.replay.find(x => x.t === tt);
      cur.review.moments.push({ g: gi, t: tt, who: T ? T.who : 'yo', v: '', what: '', better: '', img: '', board: true });
      saveSoon(); renderEditor(); return;
    }
    if (d.rmmo !== undefined) {
      if (await ask('Remove this key moment?', 'What you wrote for it will be lost.', 'Remove', 'Cancel')) { cur.review.moments.splice(+d.rmmo, 1); saveSoon(); renderEditor(); }
      return;
    }
    if (d.rmimg) { cur.review.moments[+d.rmimg].img = ''; saveSoon(); renderEditor(); return; }
    if (d.rmplan) { cur.review.plan.splice(+d.rmplan, 1); saveSoon(); renderEditor(); return; }
    if (d.addplan) { cur.review.plan.push({ t: '', w: '', d: '' }); saveSoon(); renderEditor(); return; }
    if (t.id === 'genBtn') return generate();
    if (t.id === 'printBtn') return doPrint();
    if (t.id === 'markDone') { cur.status = cur.status === 'delivered' ? 'draft' : 'delivered'; saveSoon(); renderGen(); return; }
    if (t.id === 'copyMsg') {
      const L = I18N[cur.order.lang] || I18N.en;
      const txt = L.delivery.replace('{buyer}', cur.order.buyer || '').replace('{coach}', cur.opts.coach || CFG.coach);
      try { await navigator.clipboard.writeText(txt); t.textContent = 'Copied'; } catch (err) { t.textContent = 'Copy not available here'; }
      setTimeout(() => { t.textContent = 'Copy delivery message'; }, 1800);
      return;
    }
    if (t.id === 'exportBk') {
      const all = await DB.all();
      const blob = new Blob([JSON.stringify({ app: 'palhares-review-studio', v: 1, saved: new Date().toISOString(), reviews: all })], { type: 'application/json' });
      await saveBlob(blob, 'palhares-reviews-backup-' + new Date().toISOString().slice(0, 10) + '.json');
    }
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.k && cur) {
      setP(el.dataset.k, el.type === 'checkbox' ? el.checked : el.value);
      if (view === 'editor') renderProg();
      if (view === 'gen') { if (el.dataset.k === 'opts.cta') $('#codeRow').classList.toggle('hide', !el.checked); if (el.dataset.k === 'order.lang') $('#fname').value = fname(); preview(); }
    }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.k === 'order.question' && view === 'editor') renderEditor();
    if (el.dataset.k === 'order.lang' && view === 'editor') renderProg();
    if (el.dataset.img != null && el.files && el.files[0]) {
      const f = el.files[0];
      if (f.size > 4e6) { alertMsg('That image is over 4 MB. Use a smaller screenshot.'); return; }
      const fr = new FileReader(); fr.onload = () => { cur.review.moments[+el.dataset.img].img = fr.result; saveSoon(); renderEditor(); }; fr.readAsDataURL(f); return;
    }
    if (el.id === 'file' && el.files[0]) { loadFile(el.files[0]); el.value = ''; }
    if (el.id === 'importBk' && el.files[0]) { importBackup(el.files[0]); el.value = ''; }
  });
  function alertMsg(s) { ask('Note', s, 'OK', 'Close'); }
  async function importBackup(f) {
    try {
      const j = JSON.parse(await f.text());
      const list = Array.isArray(j.reviews) ? j.reviews : [];
      let n = 0;
      for (const rv of list) if (rv && rv.id && rv.match && rv.review) { await DB.put(rv); n++; }
      const msg = $('#loadMsg'); msg.className = 'msg ok'; msg.textContent = `Restored ${n} review${n === 1 ? '' : 's'}.`;
      renderList();
    } catch (err) { const msg = $('#loadMsg'); msg.className = 'msg'; msg.textContent = 'That file isn’t a backup made with this tool.'; }
  }
  const dz = $('#drop');
  ['dragenter', 'dragover'].forEach(n => dz.addEventListener(n, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(n => dz.addEventListener(n, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').classList.contains('hide')) $('#modalNo').click(); });

  /* ---------------- start ---------------- */
  (async () => {
    $('#hdrAcademy').textContent = CFG.academy;
    if (window.claude) $('#printBtn').classList.add('hide');
    await DB.open();
    loadMedia();
    show('list');
  })();
})();
