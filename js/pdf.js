/* Builds the A4 pages of the report and turns them into a PDF. */
(function () {
  'use strict';
  const CFG = window.PRS_CONFIG;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VERDICTS = ['!!', '!', '?!', '?', '??'];

  function T(lang) {
    const L = window.PRS_I18N[lang] || window.PRS_I18N.en;
    const t = (k, v) => String(L[k] ?? window.PRS_I18N.en[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v && v[x] != null ? v[x] : '');
    t.L = L; return t;
  }
  const chips = (names, dim) => window.ManaLabFile.group(names).map(([n, c]) => `<span class="cn${dim ? ' dim' : ''}">${c > 1 ? `<b>${c}×</b> ` : ''}${esc(n)}</span>`).join('');
  const chipsG = (pairs, dim) => pairs.map(([n, c]) => `<span class="cn${dim ? ' dim' : ''}">${c > 1 ? `<b>${c}×</b> ` : ''}${esc(n)}</span>`).join('');

  function vbStyle(v) {
    if (v === '!!' || v === '!') return 'background:#17140f;color:#f6f2e8';
    if (v === '?!' || v === '?') return 'border:2px solid #17140f';
    if (v === '??') return 'border:2px dashed #8f3520;color:#8f3520';
    return 'border:1px solid #c9c1ad';
  }
  function mvBadge(v) {
    if (v === 'ok') return '<span style="width:17px;height:17px;border-radius:50%;background:#17140f;color:#f6f2e8;display:inline-flex;align-items:center;justify-content:center;font-size:10px">✓</span>';
    if (v === 'close') return '<span style="width:17px;height:17px;border-radius:50%;border:1.5px solid #17140f;display:inline-flex;align-items:center;justify-content:center;font-size:10px">~</span>';
    if (v === 'wrong') return '<span style="width:17px;height:17px;border-radius:50%;border:1.5px dashed #8f3520;color:#8f3520;display:inline-flex;align-items:center;justify-content:center;font-size:10px">✕</span>';
    return '';
  }
  function fmtDate(iso, lang) {
    if (!iso) return '';
    const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString((window.PRS_I18N[lang] || {}).locale || 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function startLabel(g, t) { return g.start === 'play' ? t('first') : g.start === 'draw' ? t('second') : t('unknown'); }
  function resLabel(g, t) { return g.result === 'win' ? t('win') : g.result === 'loss' ? t('loss') : g.result === 'draw' ? t('draw') : '—'; }
  function handLabel(g, t) { const n = 7 - (g.mulligans || 0); return g.mulligans ? t('mullTo', { n }) : t('kept', { n: 7 }); }

  function header(section) {
    const M = window.PRS_MEDIA || {};
    const lg = M.academyLogo ? `<div class="lg img"><img src="${esc(M.academyLogo)}" alt=""></div>` : `<div class="lg">PA</div>`;
    const ml = M.manalabLogo ? `<div class="lg img"><img src="${esc(M.manalabLogo)}" alt="" style="width:30px"></div>` : '';
    return `<div class="ph"><div class="l">${lg}${ml}<span class="brand" style="margin-left:4px">${esc(CFG.academy)} <span class="x">×</span> <span class="ml">ManaLab</span></span></div><span class="s">${esc(section)}</span></div>`;
  }

  function boardHtml(s, t, exact) {
    if (!s) return '';
    const side = (who, life, x, extra) => `<div><div class="who">${esc(who)} · ${life != null ? esc(life) : '?'} ♥ · ${esc(t('lands', { n: x.lands }))}</div>${x.perms.length ? chipsG(x.perms) : `<span class="muted-p">${esc(t('empty'))}</span>`}${extra || ''}</div>`;
    const hand = s.hand && s.hand.length ? `<div style="margin-top:4px"><span class="muted-p">${esc(t('inHand'))}:</span> ${chipsG(s.hand, true)}</div>` : '';
    const oh = s.oppHand != null ? `<div class="muted-p" style="margin-top:4px">${esc(t('oppHandCount', { n: s.oppHand }))}</div>` : '';
    return `<div><div class="lbl" style="margin-bottom:4px">${esc(exact ? t('boardStep') : t('board'))}</div><div class="boardp">${side(t('you'), s.life.you, s.you, hand)}${side(t('opp'), s.life.opp, s.opp, oh)}</div></div>`;
  }

  /* Each section is a list of blocks; blocks are poured into pages and a block
     that doesn't fit starts a new page. */
  function sections(rv) {
    const m = rv.match, r = rv.review, o = rv.opts, lang = rv.order.lang || 'en', t = T(lang);
    const out = [];
    const games = m.games;

    // ---- Cover
    const takes = (r.take || []).filter(x => x && x.trim());
    const rh = games.map(g => `<span class="rh ${g.result === 'win' ? 'w' : 'l'}"></span>`).join('');
    const meta = [m.format, m.event, m.bo === 3 ? t('bo3') : t('bo1'), m.platform, m.date ? t('played', { date: fmtDate(m.date, lang) }) : ''].filter(Boolean).join(' · ') + (o.hideOpp ? ' · ' + t('oppHidden') : '');
    const cover = [
      `<div style="display:flex;flex-direction:column;gap:10px;padding-top:6px"><div class="lbl" style="letter-spacing:.12em">${esc(t('coachAnalysis'))}</div>
       <h1 style="font-size:${lang === 'en' ? 62 : 50}px;line-height:1">${esc(t('review'))}</h1>
       <div style="font-size:15px;color:#3d382f">${t('preparedFor', { buyer: `<b>${esc(rv.order.buyer || '—')}</b>`, coach: `<b>${esc(o.coach || CFG.coach)}</b>` })} · ${esc(fmtDate(new Date().toISOString().slice(0, 10), lang))}</div></div>`,
      `<div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;border:1.5px solid #17140f;border-radius:6px">
        <div style="flex:1;padding:14px 18px"><div class="s" style="font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#5e584c">${esc(t('yourDeck'))}</div><div style="font-family:Cinzel,serif;font-weight:600;font-size:18px;line-height:1.25">${esc(m.deck)}</div></div>
        <div style="flex:1;padding:14px 18px;border-left:1px solid #c9c1ad"><div style="font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#5e584c">${esc(t('opponent'))}</div><div style="font-family:Cinzel,serif;font-weight:600;font-size:18px;line-height:1.25">${esc(m.opp)}</div>${!o.hideOpp && m.oppName ? `<div style="font-size:12px;color:#5e584c">${esc(m.oppName)}</div>` : ''}</div>
        <div style="padding:14px 22px;border-left:1px solid #c9c1ad;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px"><div style="font-family:Cinzel,serif;font-weight:700;font-size:30px;line-height:1">${m.score[0]}–${m.score[1]}</div><div style="display:flex;gap:7px">${rh}</div></div></div>
        <div style="font-size:11.5px;color:#5e584c">${esc(meta)}</div></div>`,
      `<div style="display:flex;gap:24px;align-items:center;padding:20px 0;border-top:1px solid #c9c1ad;border-bottom:1px solid #c9c1ad">
        <div style="flex:none;display:flex;flex-direction:column;align-items:center;gap:6px"><div style="width:92px;height:92px;border-radius:50%;border:2px solid #17140f;box-shadow:inset 0 0 0 5px #f6f2e8,inset 0 0 0 6px #17140f;display:flex;align-items:center;justify-content:center;font-family:Cinzel,serif;font-weight:700;font-size:48px">${esc(r.grade || '–')}</div><div style="font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#5e584c">${esc(t('grade'))}</div></div>
        <div style="display:flex;flex-direction:column;gap:10px">${r.headline ? `<div style="font-family:Cinzel,serif;font-weight:600;font-size:20px;line-height:1.3">“${esc(r.headline)}”</div>` : ''}<p class="pre" style="margin:0;font-size:13.5px;line-height:1.6;color:#2c2822">${esc(r.summary)}</p></div></div>`
    ];
    if (takes.length) cover.push(`<div style="display:flex;flex-direction:column;gap:12px"><h2 class="h2p">${esc(takes.length === 3 ? t('takeaways3') : t('takeaways'))}</h2>${takes.map((x, i) => `<div style="display:flex;gap:16px;align-items:baseline"><span style="font-family:Cinzel,serif;font-weight:700;font-size:28px;color:#7a5812;width:24px;flex:none">${i + 1}</span><span style="font-size:15px;line-height:1.5">${esc(x)}</span></div>`).join('')}</div>`);
    if (rv.order.question) cover.push(`<div class="boxp" style="display:flex;gap:12px;font-size:12.5px"><span style="font-family:Cinzel,serif;font-weight:700">?</span><span><b>${esc(t('yourQuestion'))}</b> “${esc(rv.order.question)}”${r.answer ? `<br>${esc(r.answer)}` : ` · ${esc(t('answered'))}`}</span></div>`);
    out.push({ title: t('review'), blocks: cover });

    // ---- Overview
    const ov = [`<h1>${esc(t('matchOverview'))}</h1>`,
      `<table class="pt"><thead><tr><th style="width:11%">${esc(t('game'))}</th><th style="width:15%">${esc(t('start'))}</th><th style="width:22%">${esc(t('hand'))}</th><th style="width:22%">${esc(t('result'))}</th><th style="width:30%">${esc(t('mullCall'))}</th></tr></thead><tbody>
      ${games.map((g, i) => { const mv = (r.mulls[i] || {}).v || ''; return `<tr><th style="font-family:'Geist Mono',monospace">${g.n}</th><td>${esc(startLabel(g, t))}</td><td>${esc(handLabel(g, t))}</td><td class="${g.result === 'loss' ? 'loss' : ''}">${g.result === 'win' ? `<b>${esc(resLabel(g, t))}</b>` : esc(resLabel(g, t))}${g.turns ? ' · ' + esc(t('turnsShort', { n: g.turns })) : ''}</td><td class="${mv === 'wrong' ? 'loss' : ''}">${esc(t.L.mv[mv] || '')}</td></tr>`; }).join('')}</tbody></table>`];
    const seen = [...new Set(games.flatMap(g => g.oppCards))];
    if (seen.length) ov.push(`<div><div class="lbl" style="margin-bottom:6px">${esc(t('oppSeen'))}</div><div>${seen.map(n => `<span class="cn">${esc(n)}</span>`).join('')}</div></div>`);
    games.forEach((g, i) => {
      const mu = r.mulls[i] || {};
      const sent = g.hands.slice(0, -1);
      const head = i === 0 ? `<h2 class="h2p" style="margin-bottom:8px">${esc(t('mulligans'))}</h2>` : '';
      ov.push(`<div>${head}<div style="display:flex;gap:14px;padding:10px 0;border-top:1px solid #c9c1ad">
        <div style="width:118px;flex:none;display:flex;flex-direction:column;gap:4px"><b>${esc(t('game'))} ${g.n} · ${esc(handLabel(g, t))}</b><span style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px" class="${mu.v === 'wrong' ? 'loss' : ''}">${mvBadge(mu.v)}${esc(t.L.mv[mu.v || ''])}</span><span style="font-size:11px;color:#5e584c">${esc(startLabel(g, t))}</span></div>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px">
          ${sent.map(h => `<div style="font-size:11px"><span class="muted-p">${esc(t('shuffled'))}:</span> ${chips(h, true)}</div>`).join('')}
          <div style="font-size:11px"><span class="muted-p">${esc(t('keptHand'))}:</span> ${chips(g.kept)}</div>
          ${g.bottomed.length ? `<div style="font-size:11px"><span class="muted-p">${esc(t('bottomed'))}:</span> ${chips(g.bottomed, true)}</div>` : ''}
          ${mu.c ? `<p class="pre" style="margin:0;line-height:1.55">${esc(mu.c)}</p>` : ''}</div></div></div>`);
    });
    const sbGames = games.filter((g, i) => i > 0);
    if (sbGames.length) {
      ov.push(`<div style="display:flex;flex-direction:column;gap:10px"><h2 class="h2p">${esc(t('sideboarding'))}</h2>
      <table class="pt"><thead><tr><th style="width:24%">${esc(t('game'))}</th><th style="width:38%">${esc(t('broughtIn'))}</th><th style="width:38%">${esc(t('tookOut'))}</th></tr></thead><tbody>
      ${sbGames.map(g => `<tr><th style="font-weight:500">${esc(t('beforeGame', { n: g.n }))}</th><td>${g.sbIn.length ? window.ManaLabFile.group(g.sbIn).map(([n, c]) => `+${c} ${esc(n)}`).join('<br>') : `<span class="muted-p">${esc(t('noChanges'))}</span>`}</td><td>${g.sbOut.length ? window.ManaLabFile.group(g.sbOut).map(([n, c]) => `−${c} ${esc(n)}`).join('<br>') : ''}</td></tr>`).join('')}</tbody></table>
      ${r.sbC ? `<div class="boxp" style="display:flex;gap:12px"><b style="flex:none">${esc(t('coach'))}</b><span class="pre">${esc(r.sbC)}</span></div>` : ''}</div>`);
    }
    out.push({ title: t('overview'), blocks: ov });

    // ---- Key moments
    const km = [`<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px"><h1>${esc(t('momentsTitle'))}</h1><div style="display:flex;gap:10px;font-size:10.5px;color:#3d382f;flex-wrap:wrap;justify-content:flex-end">${VERDICTS.map(v => `<span><b style="font-family:'Geist Mono',monospace">${esc(v)}</b> ${esc(t.L.verdicts[v])}</span>`).join('')}</div></div>
      <p style="margin:6px 0 0;font-size:12px;color:#3d382f">${esc(t('momentsIntro'))}</p>`];
    games.forEach((g, gi) => {
      const ms = (r.moments || []).filter(x => +x.g === gi).sort((a, b) => (a.t - b.t) || ((a.pi ?? 0) - (b.pi ?? 0)));
      const gh = `<h2 class="gh">${esc(t('game'))} ${g.n} · ${esc(resLabel(g, t))}</h2>`;
      if (!ms.length) { km.push(`<div style="display:flex;flex-direction:column;gap:8px">${gh}<p class="pre" style="margin:0;line-height:1.55">${esc((r.gameNotes || {})[gi] || t('noMoments'))}</p></div>`); return; }
      ms.forEach((x, k) => {
        const snap = x.snap || (g.snaps[x.t] ? (g.snaps[x.t].end || g.snaps[x.t].combat) : null);
        const life = snap ? `${snap.life.you}–${snap.life.opp}` : '';
        const good = x.v === '!' || x.v === '!!';
        km.push({ cont: k > 0 ? `<h2 class="gh">${esc(t('game'))} ${g.n} · ${esc(resLabel(g, t))} ${esc(t('cont'))}</h2>` : '', html: `<div style="display:flex;flex-direction:column;gap:8px">${k === 0 ? gh : ''}
          <div style="display:flex;gap:16px;padding:4px 0 10px;${k < ms.length - 1 ? 'border-bottom:1px solid #c9c1ad' : ''}">
          <div style="width:96px;flex:none;display:flex;flex-direction:column;gap:5px"><span class="vb" style="${vbStyle(x.v)}">${esc(x.v || '·')}</span><span style="font-family:'Geist Mono',monospace;font-size:11px">${esc(t('turnLabel', { n: x.t }))}</span><span style="font-size:10.5px;color:#5e584c">${esc(x.who === 'yo' ? t('yourTurn') : t('theirTurn'))}${life ? ' · ' + esc(life) + ' ♥' : ''}</span></div>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:7px;line-height:1.55">
            ${x.what ? `<b class="pre">${esc(x.what)}</b>` : ''}
            ${x.better ? `<div><span class="lbl">${esc(good ? t('whyWorked') : t('betterLine'))}</span><br><span class="pre">${esc(x.better)}</span></div>` : ''}
            ${o.boards && x.board !== false && snap ? boardHtml(snap, t, !!x.snap) : ''}
          </div>
          ${o.shots && x.img ? `<img src="${esc(x.img)}" alt="" style="width:190px;height:119px;object-fit:cover;flex:none;border-radius:4px;border:1px solid #8c867a">` : ''}
          </div></div>` });
      });
    });
    out.push({ title: t('moments'), blocks: km });

    // ---- Plan
    const plan = (r.plan || []).filter(p => p.t || p.d);
    const well = (r.well || []).filter(Boolean);
    const pl = [`<h1>${esc(t('planTitle'))}</h1>`];
    plan.forEach((p, i) => pl.push(`<div style="display:flex;gap:18px;padding:4px 0 12px;${i < plan.length - 1 ? 'border-bottom:1px solid #c9c1ad' : ''}"><span style="font-family:Cinzel,serif;font-weight:700;font-size:40px;line-height:.9;color:#7a5812;width:30px;flex:none">${i + 1}</span><div style="display:flex;flex-direction:column;gap:5px;line-height:1.55"><b style="font-size:15px">${esc(p.t)}</b>${p.w ? `<span><b>${esc(t('why'))}</b> ${esc(p.w)}</span>` : ''}${p.d ? `<span class="pre"><b>${esc(t('practice'))}</b> ${esc(p.d)}</span>` : ''}</div></div>`));
    if (well.length) pl.push(`<div style="display:flex;flex-direction:column;gap:8px"><h2 class="h2p">${esc(t('didWell'))}</h2>${well.map(x => `<div style="display:flex;gap:10px;line-height:1.5"><b>✓</b><span>${esc(x)}</span></div>`).join('')}</div>`);
    if (r.note) {
      const M = window.PRS_MEDIA || {};
      pl.push(`<div style="display:flex;flex-direction:column;gap:12px;padding:16px 20px;border:1.5px solid #17140f;border-radius:6px"><div style="font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:#5e584c;font-weight:600">${esc(t('noteFrom'))}</div><p class="pre" style="margin:0;font-size:14px;line-height:1.65">${esc(r.note)}</p><div style="display:flex;align-items:center;gap:14px">${M.signature ? `<img src="${esc(M.signature)}" alt="" style="height:46px;width:auto;max-width:180px;object-fit:contain">` : ''}<div><b style="font-family:Cinzel,serif;font-size:15px">${esc(o.coach || CFG.coach)}</b><br><span style="font-size:12px;color:#3d382f">${esc(CFG.academy)}</span></div></div></div>`);
    }
    if (o.cta) pl.push(`<a href="${esc(metafyUrl())}" target="_blank" rel="noopener" style="display:flex;text-decoration:none;align-items:center;justify-content:space-between;gap:20px;padding:16px 20px;border-radius:6px;background:#17140f;color:#f6f2e8"><div><b style="font-family:Cinzel,serif;font-size:16px">${esc(t('deeper'))}</b><br><span style="font-size:12.5px;color:#d6cfbd">${esc(t('book', { academy: CFG.academy }))}</span></div><div style="text-align:right;flex:none"><span style="font-family:'Geist Mono',monospace;font-size:13px">${esc(CFG.metafyLabel)}</span>${o.code ? `<br><span style="font-size:12px;color:#e2b45c">${esc(t('code', { code: o.code }))}</span>` : ''}</div></a>`);
    out.push({ title: t('plan'), blocks: pl });
    return { out, t };
  }

  // Pours blocks into pages inside `host` (must be laid out, can be off-screen)
  function build(rv, host) {
    host.innerHTML = '';
    const { out, t } = sections(rv);
    const pages = [];
    const newPage = (title, cont) => {
      const p = document.createElement('div');
      p.className = 'page';
      p.innerHTML = header(title + (cont ? ' ' + t('cont') : '')) + '<div class="pbody"></div><div class="pf"><span class="ft"></span><span class="n"></span></div>';
      host.appendChild(p); pages.push(p); return p.querySelector('.pbody');
    };
    out.forEach(sec => {
      let body = newPage(sec.title, false);
      const mk = h => { const w = document.createElement('div'); w.innerHTML = h.trim(); return w.firstElementChild || w; };
      sec.blocks.forEach(b => {
        const blk = typeof b === 'string' ? { html: b } : b;
        const el = mk(blk.html);
        body.appendChild(el);
        if (body.scrollHeight > body.clientHeight + 1 && body.children.length > 1) {
          body.removeChild(el);
          body = newPage(sec.title, true);
          if (blk.cont) body.appendChild(mk(blk.cont));
          body.appendChild(el);
        }
      });
    });
    const ft = t('footer', { buyer: rv.order.buyer || '—', order: rv.order.id || '—' });
    pages.forEach((p, i) => { p.querySelector('.ft').textContent = ft; p.querySelector('.n').textContent = `${i + 1} / ${pages.length}`; });
    return pages;
  }

  // Metafy link with ManaLab's tag: utm_source=Manalab and nothing else (Eusebio's rule for every Metafy link that comes from ManaLab)
  function metafyUrl() {
    const url = new URL(CFG.metafy);
    url.searchParams.set('utm_source', 'Manalab');
    return url.toString();
  }

  async function toPdf(pages, onProgress) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'px', format: [794, 1123], hotfixes: ['px_scaling'], compress: true });
    for (let i = 0; i < pages.length; i++) {
      onProgress && onProgress(i, pages.length);
      const c = await window.html2canvas(pages[i], { scale: 2.5, backgroundColor: '#f6f2e8', useCORS: true, logging: false, windowWidth: 794 });
      if (i) pdf.addPage([794, 1123]);
      pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 794, 1123, undefined, 'FAST');
      // the page is a picture: the links go on top of it, where the browser laid them out
      const caja = pages[i].getBoundingClientRect();
      for (const a of pages[i].querySelectorAll('a[href^="https://"]')) {
        const r = a.getBoundingClientRect();
        pdf.link(r.left - caja.left, r.top - caja.top, r.width, r.height, { url: a.href });
      }
    }
    onProgress && onProgress(pages.length, pages.length);
    return pdf.output('blob');
  }

  window.PRS_PDF = { build, toPdf, T, fmtDate, metafyUrl };
})();
