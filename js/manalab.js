/* Reads .manalab files (ManaLab "manalab-partidas" export: gzip + JSON)
   and turns them into the match object the studio works with. */
(function () {
  'use strict';

  async function bytesToText(buf) {
    const u = new Uint8Array(buf);
    if (u[0] === 0x1f && u[1] === 0x8b) {
      if (typeof DecompressionStream === 'undefined') throw new Error('browser');
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([u]).stream().pipeThrough(ds);
      return await new Response(stream).text();
    }
    return new TextDecoder('utf-8').decode(u);
  }

  // "3x Sazh's Chocobo" -> ["Sazh's Chocobo", 3]
  function splitCount(s) {
    const m = /^(\d+)x\s+(.+)$/.exec(String(s || '').trim());
    return m ? [m[2], +m[1]] : [String(s || '').trim(), 1];
  }
  function expand(list) {
    const out = [];
    (list || []).forEach(s => { const [n, c] = splitCount(s); for (let i = 0; i < c; i++) out.push(n); });
    return out.filter(Boolean);
  }
  // ["Forest","Forest","Elf"] -> [["Forest",2],["Elf",1]] keeping first-seen order
  function group(names) {
    const m = new Map();
    (names || []).forEach(n => m.set(n, (m.get(n) || 0) + 1));
    return [...m.entries()];
  }

  function prettyEvent(ev) {
    const e = String(ev || '');
    if (!e) return '';
    const map = [
      [/^Traditional_Ladder/i, 'Traditional Ranked'],
      [/^Ladder/i, 'Ranked'],
      [/^Traditional_Play|^Traditional_Constructed/i, 'Traditional Play'],
      [/^Play$|^Constructed_Play|^Constructed_BestOf1/i, 'Play'],
      [/^Constructed_BestOf3/i, 'Traditional Play']
    ];
    for (const [re, label] of map) if (re.test(e)) return label;
    return e.replace(/_/g, ' ');
  }

  function snapSummary(f) {
    if (!f) return null;
    const side = list => {
      let lands = 0; const perms = [];
      (list || []).forEach(c => {
        if (c.tierra) { lands++; return; }
        let label = c.n;
        if (c.pt) label += ' ' + c.pt;
        if (c.ficha) label += ' (token)';
        perms.push(label);
      });
      return { lands, perms: group(perms) };
    };
    const z = f.zonas || {};
    return {
      turn: f.turno, active: f.activo, phase: f.fase,
      life: { you: f.vidas ? f.vidas.yo : null, opp: f.vidas ? f.vidas.rival : null },
      hand: group((f.mano || []).map(c => c.n)),
      oppHand: z.rival ? z.rival.mano : null,
      you: side(f.campo_yo), opp: side(f.campo_rival),
      gy: { you: z.yo ? z.yo.cementerio : null, opp: z.rival ? z.rival.cementerio : null }
    };
  }

  function replayOf(det) {
    const turns = []; let cur = null;
    (det && det.linea || []).forEach(l => {
      const h = /^—\s*Turno\s+(\d+)\s*\((yo|rival)\)\s*—$/.exec(l);
      if (h) { cur = { t: +h[1], who: h[2], lines: [] }; turns.push(cur); return; }
      if (!cur) { cur = { t: 0, who: '', lines: [] }; turns.push(cur); }
      cur.lines.push(l);
    });
    const snaps = {};
    const add = (f, k) => {
      if (!f || f.turno == null) return;
      const s = snaps[f.turno] || (snaps[f.turno] = {});
      if (k === 'fin' || !s.end) s.end = snapSummary(f);
      if (k === 'combate') s.combat = snapSummary(f);
    };
    (det && det.fotos || []).forEach(f => add(f, f.fase === 'fin' ? 'fin' : 'other'));
    (det && det.momentos || []).forEach(m => add(m.foto, m.k));
    return { turns, snaps };
  }

  function notesText(n) {
    if (!n) return [];
    if (typeof n === 'string') return [n];
    const out = [];
    const walk = (o, d) => {
      if (d > 4 || o == null) return;
      if (typeof o === 'string') { if (o.trim()) out.push(o.trim()); return; }
      if (Array.isArray(o)) { o.forEach(x => walk(x, d + 1)); return; }
      if (typeof o === 'object') Object.keys(o).forEach(k => walk(o[k], d + 1));
    };
    walk(n, 0);
    return out;
  }

  function buildMatch(rows, file) {
    rows.sort((a, b) => (a.fila.partida || 0) - (b.fila.partida || 0));
    const f0 = rows[0].fila, fl = rows[rows.length - 1].fila;
    const decks = file.mazos || {};
    const dk = decks[f0.mazo_id] || null;
    const toList = o => Object.entries(o || {}).map(([n, c]) => [n, c]);
    const games = rows.map((p, i) => {
      const f = p.fila, d = p.detalle || {};
      const rp = replayOf(d);
      const hands = (d.manos || []).map(h => (h || []).map(c => Array.isArray(c) ? c[1] : (c && c.n) || String(c)));
      const drawn = hands.length ? hands[hands.length - 1] : expand(f.mano_final);
      const ev0 = (d.eventos || []).find(e => e && e.d && e.d.mano && e.d.mano['+']);
      let kept = ev0 && ev0.l === 0 ? ev0.d.mano['+'].map(c => c.n) : drawn.slice();
      if (kept.length > drawn.length) kept = drawn.slice();
      const bottomed = drawn.slice();
      kept.forEach(n => { const k = bottomed.indexOf(n); if (k >= 0) bottomed.splice(k, 1); });
      const maxTurn = Math.max(0, ...rp.turns.map(t => t.t), ...Object.keys(rp.snaps).map(Number));
      const res = String(f.resultado || d.resultado || '').toLowerCase();
      return {
        n: f.partida || i + 1,
        start: f.turno === 'play' ? 'play' : f.turno === 'draw' ? 'draw' : 'unknown',
        result: /victoria|win/.test(res) ? 'win' : /derrota|loss|lose/.test(res) ? 'loss' : /empate|draw/.test(res) ? 'draw' : 'unknown',
        reason: f.motivo || '',
        mulligans: +f.mulligans || 0,
        hands: hands.length ? hands : [expand(f.mano_inicial)],
        drawn: drawn,
        kept: kept,
        bottomed: kept.length < drawn.length ? bottomed : [],
        sbIn: expand(f.entran_sideboard), sbOut: expand(f.salen_sideboard),
        oppCards: expand(f.cartas_oponente),
        oppArch: f.arquetipo_oponente || '',
        turns: maxTurn,
        lives: d.vidas_finales ? { you: d.vidas_finales.yo, opp: d.vidas_finales.rival } : null,
        replay: rp.turns, snaps: rp.snaps,
        notes: notesText(p.notas).concat(notesText(p.coaches)),
        raw: { fila: p.fila, detalle: d }   // kept for the step-by-step replay viewer (js/replay-data.js)
      };
    });
    const wins = games.filter(g => g.result === 'win').length;
    const losses = games.filter(g => g.result === 'loss').length;
    const ev = f0.evento || '';
    const bo3 = /traditional|bestof3|bo3/i.test(ev) || games.length > 1;
    const mr = String(fl.resultado_match || '').toLowerCase();
    return {
      key: f0.match_id_arena || f0.match || ('match-' + Date.now()),
      name: f0.match || '',
      player: f0.jugador || file.jugador || '',
      deck: (dk && dk.nombre) || f0.mazo || 'Unknown deck',
      deckList: dk ? { main: toList(dk.cartas), side: toList(dk.sideboard) } : null,
      opp: f0.arquetipo_oponente || 'Unknown archetype',
      oppColors: (() => { const cs = new Set(rows.map(r => r.fila.colores_oponente || '').join('').split('')); return 'WUBRG'.split('').filter(c => cs.has(c)).join(''); })(),
      oppName: f0.oponente || '',
      format: f0.formato || '',
      event: prettyEvent(ev),
      bo: bo3 ? 3 : 1,
      platform: /mtgo/i.test(f0.plataforma || '') ? 'Magic Online' : 'MTG Arena',
      date: f0.fecha || '',
      app: file.app || '',
      score: [wins, losses],
      matchResult: /victoria|win/.test(mr) ? 'win' : /derrota|loss/.test(mr) ? 'loss' : (wins > losses ? 'win' : wins < losses ? 'loss' : 'unknown'),
      complete: !!mr,
      games
    };
  }

  // Returns a list of matches found in the file (usually one)
  async function parse(buf) {
    const text = await bytesToText(buf);
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('format'); }
    if (!j || !Array.isArray(j.partidas)) throw new Error('format');
    const byMatch = new Map();
    j.partidas.forEach(p => {
      if (!p || !p.fila) return;
      const k = p.fila.match_id_arena || p.fila.match || 'match';
      if (!byMatch.has(k)) byMatch.set(k, []);
      byMatch.get(k).push(p);
    });
    if (!byMatch.size) throw new Error('empty');
    return [...byMatch.values()].map(rows => buildMatch(rows, j));
  }

  /* Replay lines are stored in Spanish by ManaLab. Translate them. */
  // verbs: [form after "You", form after "Opponent"]
  const W = {
    en: { you: 'You', opp: 'Opponent', youObj: 'you', oppObj: 'the opponent', land: ['play', 'plays'], draw: ['draw', 'draws'], cast: ['cast', 'casts'], ab: ['use an ability of', 'uses an ability of'], atk: ['attack with', 'attacks with'], blk: ['block with', 'blocks with'], tok: ['create a token:', 'creates a token:'], die: 'dies', sac: 'is sacrificed', des: 'is destroyed', ret: 'returns to hand', exi: 'is exiled', life: 'life', dmg: 'deals', to: 'to' },
    pt: { you: 'Você', opp: 'Oponente', youObj: 'você', oppObj: 'o oponente', land: ['joga', 'joga'], draw: ['compra', 'compra'], cast: ['conjura', 'conjura'], ab: ['usa uma habilidade de', 'usa uma habilidade de'], atk: ['ataca com', 'ataca com'], blk: ['bloqueia com', 'bloqueia com'], tok: ['cria uma ficha:', 'cria uma ficha:'], die: 'morre', sac: 'é sacrificado(a)', des: 'é destruído(a)', ret: 'volta para a mão', exi: 'é exilado(a)', life: 'vida', dmg: 'causa', to: 'a' },
    es: { you: 'Tú', opp: 'Rival', youObj: 'ti', oppObj: 'el rival', land: ['juegas', 'juega'], draw: ['robas', 'roba'], cast: ['lanzas', 'lanza'], ab: ['usas una habilidad de', 'usa una habilidad de'], atk: ['atacas con', 'ataca con'], blk: ['bloqueas con', 'bloquea con'], tok: ['creas una ficha:', 'crea una ficha:'], die: 'muere', sac: 'es sacrificada', des: 'es destruida', ret: 'vuelve a la mano', exi: 'es exiliada', life: 'vida', dmg: 'hace', to: 'a' }
  };
  function who(x, w, obj) { return x === 'yo' ? (obj ? w.youObj : w.you) : x === 'rival' ? (obj ? w.oppObj : w.opp) : x; }
  function line(l, lang) {
    const w = W[lang] || W.en; let m;
    const v = (x, k) => `${who(x, w)} ${w[k][x === 'yo' ? 0 : 1]}`;
    if ((m = /^(yo|rival) juega tierra: (.+)$/.exec(l))) return `${v(m[1], 'land')} ${m[2]}`;
    if ((m = /^(yo|rival) roba: (.+)$/.exec(l))) return `${v(m[1], 'draw')} ${m[2]}`;
    if ((m = /^(yo|rival) lanza: (.+)$/.exec(l))) return `${v(m[1], 'cast')} ${m[2]}`;
    if ((m = /^(yo|rival) habilidad: (.+)$/.exec(l))) return `${v(m[1], 'ab')} ${m[2]}`;
    if ((m = /^(yo|rival) ataca con: (.+)$/.exec(l))) return `${v(m[1], 'atk')} ${m[2]}`;
    if ((m = /^(yo|rival) bloquea(?: con)?: (.+)$/.exec(l))) return `${v(m[1], 'blk')} ${m[2]}`;
    if ((m = /^(yo|rival) crea ficha: (.+)$/.exec(l))) return `${v(m[1], 'tok')} ${m[2]}`;
    if ((m = /^(yo|rival) muere(?: por daño)?: (.+)$/.exec(l))) return `${m[2]} ${w.die}`;
    if ((m = /^(yo|rival) es sacrificad[ao]: (.+)$/.exec(l))) return `${m[2]} ${w.sac}`;
    if ((m = /^(yo|rival) es destruid[ao]: (.+)$/.exec(l))) return `${m[2]} ${w.des}`;
    if ((m = /^(yo|rival) vuelve a la mano: (.+)$/.exec(l))) return `${m[2]} ${w.ret}`;
    if ((m = /^(yo|rival) (?:es )?exiliad[ao]: (.+)$/.exec(l))) return `${m[2]} ${w.exi}`;
    if ((m = /^vida (yo|rival): (.+)$/.exec(l))) return `${who(m[1], w)}: ${w.life} ${m[2]}`;
    if ((m = /^(yo|rival) daño: (.+?) → (.+?) \((\d+)\)$/.exec(l))) {
      const tgt = m[3] === 'yo' ? w.youObj : m[3] === 'rival' ? w.oppObj : m[3];
      return `${m[2]} ${w.dmg} ${m[4]} ${w.to} ${tgt}`;
    }
    return l.replace(/^yo /, w.you + ' ').replace(/^rival /, w.opp + ' ');
  }
  function mine(l) { return /^yo /.test(l) || /^vida yo/.test(l); }

  window.ManaLabFile = { parse, line, mine, group, W, snapSummary };
})();
