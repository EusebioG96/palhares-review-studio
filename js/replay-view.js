/* The step-by-step replay viewer of ManaLab (interfaz/repeticion.js, repeticion_mesa.js and repeticion_cartas.js), ported to the
   coach tool: the tilted table with both boards, the life of each player, the event of each step, the timeline with the life graph,
   the highlights, «what happened» in the turn, the summary by turns and the big card on hover. Card images come from Scryfall.
   One viewer at a time: ReplayView.mount(host, opts) returns {go, refresh, destroy}. */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PLAY_BASE_MS = 1400;              // autoplay: time between steps at 1×
  const PLAY_VELOCIDADES = [0.5, 1, 2, 4];
  const RETRASO_ZOOM_MS = 200;            // hover time before the big card shows
  const MESA_SOLAPA_DESDE = 9;            // from 9 cards in a row they overlap
  const ANCHO_GIRADA = 1.4;
  const COLORES = { W: 'w', U: 'u', B: 'b', R: 'r', G: 'g' };
  const FASES_GRUPO = { up: 'ini', dr: 'ini', m1: 'm1', bc: 'cmb', da: 'cmb', db: 'cmb', fs: 'cmb', cd: 'cmb', ec: 'cmb', m2: 'm2', fin: 'fin' };
  const ICON = {
    ataca: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><line x1="19" x2="21" y1="21" y2="19"/></svg>',
    bloquea: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
    mas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    menos: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    cruz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
    mano: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="10" height="15" rx="2"/><path d="M17 7l2 .8-3 11"/></svg>',
    vida: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>',
    pausa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
    estrella: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>'
  };

  /* ---------------- texts ---------------- */
  // Event phrases: «own» (the player's) and «other» (the opponent's) versions. {c} card, {o} target, {w} who, {n}/{a}/{b} numbers
  const FR = {
    en: { you: 'You', opp: 'Opponent', youObj: 'you', oppObj: 'the opponent',
      inicio_turno: ['Your turn {n} begins', 'Turn {n} of the opponent begins'], PlayLand: ['You play {c}', 'Opponent plays {c}'], CastSpell: ['You cast {c}', 'Opponent casts {c}'],
      Draw: ['You draw {c}', 'Opponent draws {c}'], DrawX: ['You draw a card', 'Opponent draws a card'], Discard: ['You discard {c}', 'Opponent discards {c}'],
      Resolve: '{c} resolves', ResolveHab: '{c}’s ability resolves', Countered: '{c} is countered', Destroy: '{c} is destroyed', SBA_Damage: '{c} dies from damage',
      SBA_ZeroToughness: '{c} dies (0 toughness)', Sacrifice: '{c} is sacrificed', Exile: '{c} is exiled', Mill: '{c} goes from the library to the graveyard',
      zona: { campo: '{c} enters the battlefield', cementerio: '{c} goes to the graveyard', exilio: '{c} is exiled', mano: '{c} returns to hand', biblioteca: '{c} returns to the library', pila: '{c} goes on the stack' },
      zonaX: '{c} changes zone', apunta: '{c} targets {o}', habilidad: '{c}’s ability', danio: '{c} deals {n} damage to {o}', danioX: '{c} damages {o}',
      ataca: ['You attack with {c}', 'Opponent attacks with {c}'], bloquea: '{c} blocks {o}', ficha: '{c} token is created',
      vida: ['Your life: {a} → {b}', 'Opponent’s life: {a} → {b}'], ctrMas: '{c} gets counters ({d})', ctrMenos: '{c} loses counters ({d})', fin: 'End of turn', mulligan: 'Mulligan {n}: new hand', inicio: 'Opening hand' },
    pt: { you: 'Você', opp: 'Oponente', youObj: 'você', oppObj: 'o oponente',
      inicio_turno: ['Começa o seu turno {n}', 'Começa o turno {n} do oponente'], PlayLand: ['Você joga {c}', 'O oponente joga {c}'], CastSpell: ['Você conjura {c}', 'O oponente conjura {c}'],
      Draw: ['Você compra {c}', 'O oponente compra {c}'], DrawX: ['Você compra uma carta', 'O oponente compra uma carta'], Discard: ['Você descarta {c}', 'O oponente descarta {c}'],
      Resolve: '{c} resolve', ResolveHab: 'A habilidade de {c} resolve', Countered: '{c} é anulada', Destroy: '{c} é destruída', SBA_Damage: '{c} morre por dano',
      SBA_ZeroToughness: '{c} morre (resistência 0)', Sacrifice: '{c} é sacrificada', Exile: '{c} é exilada', Mill: '{c} vai do grimório para o cemitério',
      zona: { campo: '{c} entra no campo de batalha', cementerio: '{c} vai para o cemitério', exilio: '{c} é exilada', mano: '{c} volta para a mão', biblioteca: '{c} volta para o grimório', pila: '{c} vai para a pilha' },
      zonaX: '{c} muda de zona', apunta: '{c} tem como alvo {o}', habilidad: 'Habilidade de {c}', danio: '{c} causa {n} de dano a {o}', danioX: '{c} causa dano a {o}',
      ataca: ['Você ataca com {c}', 'O oponente ataca com {c}'], bloquea: '{c} bloqueia {o}', ficha: 'É criada a ficha {c}',
      vida: ['Sua vida: {a} → {b}', 'Vida do oponente: {a} → {b}'], ctrMas: '{c} recebe marcadores ({d})', ctrMenos: '{c} perde marcadores ({d})', fin: 'Fim do turno', mulligan: 'Mulligan {n}: nova mão', inicio: 'Mão inicial' },
    es: { you: 'Tú', opp: 'Rival', youObj: 'ti', oppObj: 'el rival',
      inicio_turno: ['Empieza tu turno {n}', 'Empieza el turno {n} del rival'], PlayLand: ['Juegas {c}', 'El rival juega {c}'], CastSpell: ['Lanzas {c}', 'El rival lanza {c}'],
      Draw: ['Robas {c}', 'El rival roba {c}'], DrawX: ['Robas una carta', 'El rival roba una carta'], Discard: ['Descartas {c}', 'El rival descarta {c}'],
      Resolve: 'Se resuelve {c}', ResolveHab: 'Se resuelve la habilidad de {c}', Countered: '{c} es anulada', Destroy: '{c} es destruida', SBA_Damage: '{c} muere por daño',
      SBA_ZeroToughness: '{c} muere (resistencia 0)', Sacrifice: '{c} es sacrificada', Exile: '{c} es exiliada', Mill: '{c} va al cementerio desde la biblioteca',
      zona: { campo: '{c} entra al campo', cementerio: '{c} va al cementerio', exilio: '{c} es exiliada', mano: '{c} vuelve a la mano', biblioteca: '{c} vuelve a la biblioteca', pila: '{c} va a la pila' },
      zonaX: '{c} cambia de zona', apunta: '{c} apunta a {o}', habilidad: 'Habilidad de {c}', danio: '{c} hace {n} de daño a {o}', danioX: '{c} daña a {o}',
      ataca: ['Atacas con {c}', 'El rival ataca con {c}'], bloquea: '{c} bloquea a {o}', ficha: 'Se crea la ficha {c}',
      vida: ['Tu vida: {a} → {b}', 'Vida del rival: {a} → {b}'], ctrMas: '{c} recibe contadores ({d})', ctrMenos: '{c} pierde contadores ({d})', fin: 'Fin del turno', mulligan: 'Mulligan {n}: nueva mano', inicio: 'Mano inicial' }
  };
  const UI = {
    pt: { prev: 'Anterior', next: 'Próximo', play: 'Reproduzir', pause: 'Pausar', speed: 'Velocidade', view: 'Vista', board: 'Mesa', summary: 'Resumo',
      step: 'Passo {i} de {n}', turn: 'Turno', timeline: 'Linha do tempo', lifeGraph: 'Vida de cada jogador ao longo do jogo', highlights: 'Destaques',
      openHand: 'Mão inicial', mulligans: 'Mulligans', firstAttack: 'Primeiro ataque', firstLoss: 'Primeira baixa', life: 'Vida', end: 'Final', won: 'Vitória', lost: 'Derrota', unknown: 'Desconhecido',
      tShort: 'T{n}', turnOf: 'Turno {n} · {w}', phases: { ini: 'Início do turno', m1: 'Fase principal 1', cmb: 'Combate', m2: 'Fase principal 2', fin: 'Final do turno' },
      what: 'O que aconteceu', changes: 'Mudanças neste passo', ch: { entra: 'Entra no campo', sale: 'Sai do campo', roba: 'Compra', pila: 'Vai para a pilha', cem: 'Vai para o cemitério', exi: 'É exilada', mano: 'Volta para a mão' }, dies: 'Morre', changeZone: 'Muda de zona',
      hand: 'Mão do jogador', stack: 'Pilha', library: 'Grimório {n}', graveyard: 'Cemitério: {n}', exile: 'Exílio: {n}', handN: 'Mão: {n}',
      legEvent: 'Evento', legNew: 'Nova', legAttack: 'Ataca', legBlock: 'Bloqueia', legDamage: 'Dano', attacks: 'Ataca', blocks: 'Bloqueia', blocksX: 'Bloqueia {x}', blocked: 'Bloqueada', newC: 'Nova', leaves: 'Sai do campo',
      tapped: 'virada', token: 'ficha', ability: 'habilidade', counter: 'marcador', tappedN: 'viradas',
      noteEvent: 'Mesa logo depois deste evento.', noteTurn: 'Mesa no fim do turno.', noteMull: 'Nova mão depois do mulligan.', noteStart: 'Mesa no começo do jogo.', noteEnd: 'Mesa no fim do jogo.',
      start: 'Começa', first: 'Primeiro', second: 'Segundo', kept: 'Mão com que jogou', bottom: 'Para o fundo', result: 'Resultado', reason: 'Motivo',
      keys: 'Use ← e → para avançar e voltar um evento; com Shift, de turno em turno.', keysT: 'Use ← e → para avançar e voltar; com Shift, de turno em turno.',
      oldTurns: 'Este jogo foi registrado com uma versão anterior do ManaLab: aparece um passo por turno, não um por evento.',
      mtgo: 'O Magic Online não envia as fases nem as cartas viradas: o que tem a marca ≈ não está confirmado.', truncated: 'Jogo muito longo: o replay está cortado.',
      sumPlays: 'Jogadas', sumAttack: 'Ataque', sumLosses: 'Baixas', sumLands: 'Terrenos: {n}', sumHelp: 'Clique num turno para vê-lo na mesa.', noPlays: 'Nenhuma jogada registrada neste turno.',
      mark: 'Marcar como momento-chave', marked: 'Momento-chave marcado', noImg: 'Sem imagem: Scryfall não respondeu ou a carta não existe lá.', close: 'Fechar', flip: 'Virar',
      noReplay: 'Este jogo não tem replay no arquivo.', badReplay: 'Não foi possível abrir o replay deste jogo.' },
    en: { prev: 'Previous', next: 'Next', play: 'Play', pause: 'Pause', speed: 'Speed', view: 'View', board: 'Board', summary: 'Summary',
      step: 'Step {i} of {n}', turn: 'Turn', timeline: 'Timeline', lifeGraph: 'Life of each player through the game', highlights: 'Highlights',
      openHand: 'Opening hand', mulligans: 'Mulligans', firstAttack: 'First attack', firstLoss: 'First casualty', life: 'Life', end: 'End', won: 'Win', lost: 'Loss', unknown: 'Unknown',
      tShort: 'T{n}', turnOf: 'Turn {n} · {w}', phases: { ini: 'Beginning of turn', m1: 'Main phase 1', cmb: 'Combat', m2: 'Main phase 2', fin: 'End of turn' },
      what: 'What happened', changes: 'Changes in this step', ch: { entra: 'Enters the battlefield', sale: 'Leaves the battlefield', roba: 'Draws', pila: 'Goes on the stack', cem: 'Goes to the graveyard', exi: 'Is exiled', mano: 'Returns to hand' }, dies: 'Dies', changeZone: 'Changes zone',
      hand: 'Player’s hand', stack: 'Stack', library: 'Library {n}', graveyard: 'Graveyard: {n}', exile: 'Exile: {n}', handN: 'Hand: {n}',
      legEvent: 'Event', legNew: 'New', legAttack: 'Attacks', legBlock: 'Blocks', legDamage: 'Damage', attacks: 'Attacks', blocks: 'Blocks', blocksX: 'Blocks {x}', blocked: 'Blocked', newC: 'New', leaves: 'Leaves the battlefield',
      tapped: 'tapped', token: 'token', ability: 'ability', counter: 'counter', tappedN: 'tapped',
      noteEvent: 'Board right after this event.', noteTurn: 'Board at the end of the turn.', noteMull: 'New hand after the mulligan.', noteStart: 'Board at the start of the game.', noteEnd: 'Board at the end of the game.',
      start: 'Start', first: 'First', second: 'Second', kept: 'Hand played', bottom: 'Bottom', result: 'Result', reason: 'Reason',
      keys: 'Use ← and → to move one event; with Shift, one turn.', keysT: 'Use ← and → to move; with Shift, one turn.',
      oldTurns: 'This game was saved by an older ManaLab: one step per turn, not one per event.',
      mtgo: 'Magic Online doesn’t send phases or tapped cards: anything marked ≈ is not confirmed.', truncated: 'Very long game: the replay is cut.',
      sumPlays: 'Plays', sumAttack: 'Attack', sumLosses: 'Casualties', sumLands: 'Lands: {n}', sumHelp: 'Click a turn to see it on the board.', noPlays: 'No plays recorded this turn.',
      mark: 'Mark as key moment', marked: 'Key moment marked', noImg: 'No image: Scryfall didn’t answer or the card isn’t there.', close: 'Close', flip: 'Flip',
      noReplay: 'This game has no replay in the file.', badReplay: 'This game’s replay couldn’t be opened.' }
  };
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => v && v[k] != null ? v[k] : '');
  const M1 = '\u0001', M2 = '\u0002';
  const marca = s => (s ? M1 + s + M2 : '');
  const sinMarcas = s => String(s).replace(/[\u0001\u0002]/g, '');
  const htmlMarcas = s => esc(s).replace(/\u0001/g, '<b>').replace(/\u0002/g, '</b>');
  const eventoDe = p => (p && p.eventos && p.eventos[0]) || null;

  // The phrase of a step's event in `lang` (en, pt, es), with card names wrapped in marks
  function frase(p, lang) {
    const F = FR[lang] || FR.en, e = eventoDe(p);
    if (!e) return p.tipo === 'inicio' ? F.inicio : '';
    const own = e.q === 'yo' ? 0 : 1, c = marca(e.carta);
    const obj = o => String(o || '').split(',').map(x => x.trim()).map(x => x === 'yo' ? F.youObj : x === 'rival' ? F.oppObj : x).join(', ');
    switch (e.tipo) {
      case 'inicio_turno': return fill(F.inicio_turno[own], { n: e.turno });
      case 'PlayLand': case 'CastSpell': case 'Discard': return fill(F[e.tipo][own], { c });
      case 'Draw': return e.carta ? fill(F.Draw[own], { c }) : F.DrawX[own];
      case 'Resolve': return fill(e.hab ? F.ResolveHab : F.Resolve, { c });
      case 'Countered': case 'Destroy': case 'SBA_Damage': case 'SBA_ZeroToughness': case 'Sacrifice': case 'Exile': case 'Mill': return fill(F[e.tipo], { c });
      case 'Return': return fill(e.zona && e.zona !== 'mano' ? (F.zona[e.zona] || F.zonaX) : F.zona.mano, { c });
      case 'apunta': return fill(F.apunta, { c, o: marca(obj(e.objetivo)) });
      case 'habilidad': return fill(F.habilidad, { c });
      case 'daño': return fill(e.cantidad ? F.danio : F.danioX, { c, n: e.cantidad, o: marca(obj(e.objetivo)) });
      case 'ataca con': return fill(F.ataca[own], { c });
      case 'bloquea': return fill(F.bloquea, { c, o: marca(obj(e.objetivo)) });
      case 'crea ficha': return fill(F.ficha, { c });
      case 'vida': return fill(F.vida[own], { a: e.vida[0], b: e.vida[1] });
      case 'contador': return fill(e.x < 0 ? F.ctrMenos : F.ctrMas, { c, d: e.det || ((e.x > 0 ? '+' : '') + e.x) });
      case 'zona': return fill(F.zona[e.zona] || F.zonaX, { c });
      case 'fin': return F.fin;
      case 'mulligan': return fill(F.mulligan, { n: e.n });
      default: return window.ManaLabFile ? window.ManaLabFile.line(e.texto || '', lang) : (e.texto || '');
    }
  }

  /* ---------------- the viewer ---------------- */
  let activo = null;   // the mounted viewer (keyboard goes to it)

  function mount(host, opts) {
    if (activo) activo.destroy();
    const data = opts.data;
    const L = UI[opts.lang] || UI.pt, lang = opts.lang || 'pt';
    const u = (k, v) => fill(L[k] ?? k, v);
    if (!data || !data.ok) {
      host.innerHTML = `<div class="mlrep"><p class="ayuda">${esc(u(data && data.msg === 'badReplay' ? 'badReplay' : 'noReplay'))}</p></div>`;
      return { go() {}, refresh() {}, destroy() { host.innerHTML = ''; } };
    }
    const pasos = data.pasos, porEventos = data.modo !== 'turnos';
    const S = { i: Math.max(0, Math.min(opts.start || 0, pasos.length - 1)), vista: 'tablero', zona: null, play: { on: false, vel: 1, t: 0 }, zoom: { g: null, fijo: false, el: null, t: 0, n: '' } };
    const nombres = { yo: opts.names && opts.names.yo || FR[lang].you, rival: opts.names && opts.names.rival || FR[lang].opp };

    /* ---- cards and images (Scryfall) ---- */
    const urlImg = (c, size) => {
      const g = +c.g;
      if (!g) return urlNombre(c.n, size);
      return `https://api.scryfall.com/cards/${data.mtgo ? 'mtgo' : 'arena'}/${g}?format=image&version=${size}`;
    };
    const urlNombre = (n, size) => `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(n || '')}&format=image&version=${size}`;
    const claseColor = c => { const k = String(c.col || '').replace(/[^WUBRG]/g, ''); return k.length > 1 ? 'col-m' : k.length === 1 ? 'col-' + COLORES[k] : (c.tierra ? 'col-t' : 'col-t'); };
    const gemas = (letras, grande) => { const s = [...'WUBRG'].filter(x => String(letras || '').includes(x)); return s.length ? `<span class="gemas">${s.map(x => `<span class="g g${x}${grande ? ' gl' : ''}"></span>`).join('')}</span>` : ''; };
    function htmlImagen(c) {
      const color = String(c.col || '').replace(/[^WUBRG]/g, '');
      return `<span class="cp-img cp-relleno ${claseColor(c)}"><b class="cp-rn">${esc(c.n)}</b>${color ? `<span class="cp-gema">${gemas(color)}</span>` : ''}`
        + `<img src="${esc(urlImg(c, 'small'))}" data-n="${esc(c.n)}" alt="" loading="lazy" decoding="async" draggable="false" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></span>`;
    }
    const cartaGirada = (c, o = {}) => ((o.n || 1) > 1 ? o.giradas === o.n : !!c.girada);
    const nombrePorId = id => { const f = pasos[S.i].foto || {}; return ([...(f.campo_yo || []), ...(f.campo_rival || [])].find(c => c.i === id) || {}).n || ''; };
    const insignia = (clase, texto, extra = '') => `<b class="${clase}" style="--letras:${String(texto).length + extra.replace(/<[^>]*>/g, '').length}">${esc(texto)}${extra}</b>`;
    function htmlCarta(c, o = {}) {
      const n = o.n || 1, girada = cartaGirada(c, o);
      const cl = ['cp', girada && 'girada', c.ficha && 'ficha', c.tierra && !c.criatura && 'tierra', o.mano && 'mano', c.nuevo && 'nuevo', c.foco && 'foco', c.hab && 'hab', c.ataca && 'ataca',
        (c.bloquea || []).length && 'bloquea', c.bloqueada && 'bloqueada', c.danio_recibido && 'herida', c.planeswalker && 'pw', o.fantasma && 'fantasma'].filter(Boolean).join(' ');
      const ctr = Object.entries(c.ctr || {}).map(([k, v]) => (k === '1' ? `+1/+1 ×${v}` : `${L.counter} ×${v}`)).join(' · ');
      const bloqueaA = (c.bloquea || []).map(nombrePorId).filter(Boolean).join(', ');
      const ins = [
        c.pt ? insignia('cp-pt' + (c.danio ? ' mal' : ''), c.pt) : '',
        Number.isFinite(c.lealtad) ? insignia('cp-ley', c.lealtad) : '',
        n > 1 ? insignia('cp-n', `×${n}`, o.giradas && o.giradas < n ? ` <small>(${o.giradas} ${esc(L.tappedN)})</small>` : '') : '',
        ctr ? insignia('cp-ctr', ctr) : '',
        c.ataca ? `<i class="cp-ico ataca" title="${esc(L.attacks)}">${ICON.ataca}</i>` : '',
        (c.bloquea || []).length ? `<i class="cp-ico bloquea" title="${esc(L.blocks)}">${ICON.bloquea}</i>` : '',
        c.nuevo ? `<i class="cp-ico nuevo" title="${esc(L.newC)}">${ICON.mas}</i>` : '',
        o.fantasma ? `<i class="cp-ico sale" title="${esc(L.leaves)}">${ICON.menos}</i>` : '',
        c.danio_recibido ? `<b class="cp-dano">−${esc(c.danio_recibido)}</b>` : ''
      ].join('');
      const titulo = [c.n, c.hab ? L.ability : '', girada ? L.tapped : '', c.ficha ? L.token : '', bloqueaA ? u('blocksX', { x: bloqueaA }) : '', c.bloqueada ? L.blocked : '', ctr].filter(Boolean).join(' · ');
      return `<button type="button" class="${cl}" data-g="${+c.g || 0}" data-n="${esc(c.n)}" title="${esc(titulo)}" aria-label="${esc(titulo)}">${htmlImagen(c)}${ins}</button>`;
    }
    function grupoTierras(cartas) {
      const m = new Map();
      for (const c of cartas) { const k = c.n + (c.nuevo ? '*' : '') + (c.foco ? '!' : '') + (c.ficha ? 'f' : ''); const x = m.get(k) || { c, n: 0, g: 0 }; x.n++; if (c.girada) x.g++; m.set(k, x); }
      return [...m.values()];
    }
    function fila(clave, clase, cartas) {
      const n = cartas.length, anchos = cartas.reduce((s, c) => s + (c.girada ? ANCHO_GIRADA : 1), 0);
      return `<div class="rf ${clase}${n >= MESA_SOLAPA_DESDE ? ' solapa' : ''}" data-reg="${clave}" style="--n:${n};--u:${anchos.toFixed(1)}">${cartas.map(c => c.html).join('')}</div>`;
    }
    function filasDelLado(lado, campo, paso) {
      const tierras = grupoTierras(campo.filter(c => c.tierra && !c.criatura)).map(k => { const o = { n: k.n, giradas: k.g }; return { html: htmlCarta(k.c, o), girada: cartaGirada(k.c, o) }; });
      const sueltas = [...campo.filter(c => c.criatura), ...campo.filter(c => !c.criatura && !c.tierra)].map(c => ({ html: htmlCarta(c), girada: cartaGirada(c) }));
      const fantasmas = (paso.salidas || []).filter(s => s.q === lado).map(s => ({ html: htmlCarta(s, { fantasma: true }), girada: false }));
      return { tierras: fila('tierras_' + lado, 'tierras', tierras), perm: fila('perm_' + lado, 'permanentes', [...sueltas, ...fantasmas]) };
    }
    function htmlZonas(q, f, paso) {
      const z = (f.zonas || {})[q] || {};
      const lista = (f.cementerio || {})[q] || [], exi = (f.exilio || {})[q] || [];
      const llegan = new Set((paso.cambios || []).filter(x => x.q === q && !['pila', 'entra', 'mano', 'roba'].includes(x.t)).map(x => x.a));
      const chip = (clave, texto, n, cartas, nuevo) => (n == null ? '' : cartas && cartas.length
        ? `<button type="button" class="rz${nuevo ? ' nuevo' : ''}" data-zona="${clave}_${q}" aria-expanded="${S.zona === clave + '_' + q}">${esc(texto)}</button>` : `<span class="rz">${esc(texto)}</span>`);
      const nMano = Math.max(0, Math.min(+z.mano || 0, 12));
      const mano = q === 'rival' && z.mano > 0
        ? `<span class="rz mano-rival" title="${esc(u('handN', { n: z.mano }))}"><span class="abanico" aria-hidden="true">${Array.from({ length: nMano }, (_x, k) => `<i class="dorso" style="--k:${nMano > 1 ? (k / (nMano - 1) - 0.5).toFixed(3) : 0}"></i>`).join('')}</span><b>${esc(z.mano)}</b></span>`
        : (z.mano != null ? `<span class="rz">${esc(u('handN', { n: z.mano }))}</span>` : '');
      return `<div class="rj-zonas">${mano}${chip('lib', u('library', { n: z.biblioteca }), z.biblioteca, null)}${chip('cem', u('graveyard', { n: z.cementerio || 0 }), z.cementerio != null ? 1 : null, lista, llegan.has('cementerio'))}${chip('exi', u('exile', { n: z.exilio || 0 }), z.exilio ? 1 : null, exi, llegan.has('exilio'))}</div>`;
    }
    function htmlPanelZona(q, f) {
      const clave = S.zona || '';
      if (!clave.endsWith('_' + q)) return '';
      const cartas = clave.startsWith('cem') ? (f.cementerio || {})[q] : (f.exilio || {})[q];
      if (!(cartas || []).length) return '';
      const tit = clave.startsWith('cem') ? u('graveyard', { n: cartas.length }) : u('exile', { n: cartas.length });
      return `<div class="rz-panel"><span class="rz-tit">${esc(tit)}</span><div class="rf-g cartas">${cartas.map(c => htmlCarta(c, { mano: true })).join('')}</div></div>`;
    }
    function htmlJugador(q, f, prev) {
      const vida = (f.vidas || {})[q], antes = prev ? (prev.vidas || {})[q] : null;
      const delta = Number.isFinite(vida) && Number.isFinite(antes) ? vida - antes : 0;
      const cambio = delta ? `<span class="rj-delta ${delta > 0 ? 'bien' : 'mal'}">${delta > 0 ? '+' : '−'}${Math.abs(delta)}</span>` : '';
      const linea = `${gemas((opts.colors || {})[q], true)}<span class="rj-nom">${esc(nombres[q])}</span><span class="rj-vida" role="group" aria-label="${esc(L.life)}"><b>${esc(vida ?? '—')}</b>${cambio}</span>`;
      return `<div class="rj ${q}"><div class="rj-linea">${linea}</div>${htmlZonas(q, f, pasos[S.i])}</div>`;
    }
    const tituloPaso = p => p.tipo === 'turno' ? u('turnOf', { n: p.turno, w: nombres[p.activo] || '' }) : p.tipo === 'mulligan' ? `Mulligan ${p.n_evento}`
      : p.tipo === 'final' ? `${L.end} · ${p.resultado === 'victoria' ? L.won : p.resultado === 'derrota' ? L.lost : L.unknown}` : L.openHand;
    const etiquetaFase = e => (e && FASES_GRUPO[e.fase] ? L.phases[FASES_GRUPO[e.fase]] : '');
    function htmlBanner(p) {
      const e = eventoDe(p);
      const fase = e && p.tipo === 'turno' && e.tipo !== 'inicio_turno' ? etiquetaFase(e) : '';
      const inc = e && (e.fi || e.gi) ? '≈' : '';
      return `<div class="rep-evento${e && e.q ? ' ' + esc(e.q) : ''}"><span class="re-txt">${htmlMarcas(frase(p, lang))}</span>${fase ? `<span class="re-fase">${esc(fase)}</span>` : ''}${inc ? `<span class="re-inc">≈</span>` : ''}</div>`;
    }
    function htmlTurnoMesa(p) {
      const titulo = tituloPaso(p);
      const conFrase = porEventos && sinMarcas(frase(p, lang)) !== titulo;
      return `<div class="mesa-turno"><b>${esc(titulo)}</b>${conFrase ? htmlBanner(p) : '<span></span>'}</div>`;
    }
    function htmlPila(f) {
      const pila = f.pila || [];
      return `<div class="rt-pila" aria-label="${esc(L.stack)}">${pila.length ? `<span class="rt-pila-tit">${esc(L.stack)}</span>${pila.map(c => htmlCarta(c, { mano: true })).join('')}` : ''}</div>`;
    }
    function htmlLeyenda(f) {
      const todas = [...(f.campo_yo || []), ...(f.campo_rival || []), ...(f.mano || []), ...(f.pila || [])];
      const usa = k => todas.some(c => (Array.isArray(c[k]) ? c[k].length : c[k]));
      const x = [usa('foco') ? ['foco', 'mas', L.legEvent] : null, usa('nuevo') ? ['nuevo', 'mas', L.legNew] : null, usa('ataca') ? ['ataca', 'ataca', L.legAttack] : null,
        usa('bloquea') ? ['bloquea', 'bloquea', L.legBlock] : null, usa('danio_recibido') ? ['herida', 'menos', L.legDamage] : null].filter(Boolean);
      return x.length ? `<div class="rep-leyenda">${x.map(([k, i, tx]) => `<span class="lg ${k}">${ICON[i]}${esc(tx)}</span>`).join('')}</div>` : '';
    }
    function nota(p) {
      if (p.tipo === 'turno') return porEventos ? L.noteEvent : L.noteTurn;
      return p.tipo === 'mulligan' ? L.noteMull : p.tipo === 'inicio' ? L.noteStart : p.tipo === 'final' ? L.noteEnd : '';
    }
    function fotoAnterior(i) { for (let j = i - 1; j >= 0; j--) if (pasos[j].foto) return pasos[j].foto; return null; }
    function htmlMesa(p) {
      const f = p.foto, prev = fotoAnterior(S.i);
      const r = filasDelLado('rival', f.campo_rival || [], p), y = filasDelLado('yo', f.campo_yo || [], p);
      const mano = f.mano || [];
      return `<div class="rep-mesa"><div class="rep-tablero mesa"><div class="mesa-cab">${htmlJugador('rival', f, prev)}${htmlTurnoMesa(p)}${htmlJugador('yo', f, prev)}</div>`
        + `<div class="mesa-escena"><div class="mesa-tapete"><div class="rt rival"><div class="rt-filas">${r.tierras}${r.perm}</div></div>`
        + `<div class="rt-centro${porEventos ? ' con-pila' : ''}">${porEventos ? htmlPila(f) : ''}</div>`
        + `<div class="rt yo"><div class="rt-filas">${y.perm}${y.tierras}</div></div></div></div></div></div>`
        + `<div class="rep-bajo"><div class="mesa-zonas">${htmlPanelZona('rival', f)}${htmlPanelZona('yo', f)}</div>`
        + `<div class="rt-mano"><span class="rt-mano-tit">${esc(L.hand)}</span><div class="rf mano">${mano.map(c => htmlCarta(c, { mano: true })).join('') || '<span class="guion">—</span>'}</div></div>`
        + `<div class="mesa-pie">${htmlLeyenda(f)}<p class="ayuda">${esc(nota(p))}</p></div></div>`;
    }
    const lista = (arr) => { if (!arr || !arr.length) return '<span class="guion">—</span>'; const m = new Map(); for (const n of arr) m.set(n, (m.get(n) || 0) + 1); return `<div class="cartas">${[...m].map(([n, k]) => `<span class="carta">${k > 1 ? `<b>${k}</b>` : ''}${esc(n)}</span>`).join('')}</div>`; };
    const campo = (tit, html) => `<div class="campo"><span class="campo-tit">${esc(tit)}</span>${html}</div>`;
    const dato = (tit, v, cl = '') => `<div class="dato"><div class="e-tit">${esc(tit)}</div><div class="v ${cl}">${esc(v || '—')}</div></div>`;
    function htmlExtra(p) {
      if (p.tipo === 'inicio') {
        let h = `<div class="datos">${dato(L.start, p.turno_inicial === 'play' ? L.first : p.turno_inicial === 'draw' ? L.second : '—')}${dato(L.mulligans, String(p.mulligans))}</div>${campo(L.openHand, lista(p.mano_inicial))}`;
        if (p.mulligans) h += campo(L.kept, lista(p.mano_final));
        return h + (p.al_fondo ? campo(L.bottom, lista(p.al_fondo)) : '');
      }
      if (p.tipo === 'mulligan') return p.al_fondo ? campo(L.bottom, lista(p.al_fondo)) : '';
      if (p.tipo === 'final') return `<div class="datos">${dato(L.result, p.resultado === 'victoria' ? L.won : p.resultado === 'derrota' ? L.lost : L.unknown, p.resultado === 'victoria' ? 'bien' : p.resultado === 'derrota' ? 'mal' : '')}${p.motivo ? dato(L.reason, p.motivo) : ''}</div>`;
      return '';
    }
    function htmlCambios(p) {
      const c = p.cambios || [];
      if (!c.length) return '';
      return `<div class="rep-cambios"><span class="rep-cambios-tit">${esc(L.changes)}</span>` + c.map(x =>
        `<button type="button" class="rcb ${esc(x.t)}${x.motivo === 'muere' ? ' muere' : ''}" data-g="${+x.g || 0}" data-n="${esc(x.n)}" title="${esc(nombres[x.q] || '')}">${ICON[x.t === 'sale' ? 'menos' : 'mas']}<span>${esc(x.motivo === 'muere' ? L.dies : (L.ch[x.t] || L.changeZone))}</span><b>${esc(x.n)}</b></button>`).join('') + '</div>';
    }
    const grupoPaso = p => (p.tipo === 'turno' ? 't' + p.turno : p.tipo === 'mulligan' ? 'inicio' : p.tipo);
    function rango(i) { const g = grupoPaso(pasos[i]); let a = i, b = i; while (a > 0 && grupoPaso(pasos[a - 1]) === g) a--; while (b < pasos.length - 1 && grupoPaso(pasos[b + 1]) === g) b++; return [a, b]; }
    const quien = q => (q ? `<span class="quien ${esc(q)}">${esc(nombres[q] || '')}</span>` : '');
    function htmlQuePaso(p) {
      if (!porEventos) {
        if (!p.eventos.length) return p.tipo === 'turno' ? `<p class="ayuda">${esc(L.noPlays)}</p>` : '';
        return campo(L.what, `<div class="rep-lista"><ol class="rep-eventos">${p.eventos.map(e => `<li>${quien(e.q)}<span class="que">${htmlMarcas(frase({ eventos: [e] }, lang))}</span></li>`).join('')}</ol></div>`);
      }
      const [a, b] = rango(S.i);
      if (a === b && p.tipo !== 'turno') return '';
      let html = '', actual = null, abierto = false;
      for (let j = a; j <= b; j++) {
        const pj = pasos[j], e = eventoDe(pj);
        const g = e && FASES_GRUPO[e.fase] ? FASES_GRUPO[e.fase] : actual || 'ini';
        if (g !== actual) { html += (abierto ? '</ol></div>' : '') + `<div class="rep-fase"><span class="rep-fase-tit">${esc(L.phases[g])}</span><ol class="rep-eventos">`; abierto = true; actual = g; }
        html += `<li class="re-item${j === S.i ? ' actual' : ''}"><button type="button" data-i="${j}"${j === S.i ? ' aria-current="step"' : ''}>${quien(e && e.q)}<span class="que">${htmlMarcas(frase(pj, lang))}</span></button></li>`;
      }
      return campo(L.what, `<div class="rep-lista">${html + (abierto ? '</ol></div>' : '')}</div>`);
    }
    function htmlResumen() {
      const turnos = data.turnos;
      if (!turnos.length) return `<p class="ayuda">${esc(L.noPlays)}</p>`;
      const signo = d => (d ? `<span class="${d > 0 ? 'bien' : 'mal'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>` : '<span class="guion">0</span>');
      const jugadas = (x, q) => [x.tierras[q] ? u('sumLands', { n: x.tierras[q] }) : '', ...x.lanza[q]].filter(Boolean).map(esc).join(', ');
      const celda = (x, fn) => ['yo', 'rival'].map(q => { const s = fn(x, q); return s ? `<div>${quien(q)} ${s}</div>` : ''; }).join('');
      const filas = turnos.map(x => `<tr data-i="${x.i}" tabindex="0" class="${x.i <= S.i && S.i <= x.fin ? 'actual' : ''}"><td class="num">${x.turno} ${quien(x.activo)}</td>
        <td>${celda(x, jugadas)}</td><td>${x.ataca.length ? esc(x.ataca.join(', ')) : '<span class="guion">—</span>'}</td><td class="num">${signo(x.vida.yo)}<small> / </small>${signo(x.vida.rival)}</td>
        <td>${celda(x, (y, q) => y.muertes[q].map(esc).join(', '))}</td></tr>`).join('');
      return `<div class="tabla-scroll"><table class="tabla rep-resumen"><thead><tr><th>${esc(L.turn)}</th><th>${esc(L.sumPlays)}</th><th>${esc(L.sumAttack)}</th><th class="num">${esc(L.life)}</th><th>${esc(L.sumLosses)}</th></tr></thead><tbody>${filas}</tbody></table></div><p class="ayuda">${esc(L.sumHelp)}</p>`;
    }

    /* ---- timeline, life graph, highlights ---- */
    function htmlLinea() {
      const n = pasos.length, etiquetas = [];
      pasos.forEach((p, i) => {
        if (p.tipo === 'turno' && (i === 0 || pasos[i - 1].turno !== p.turno)) etiquetas.push({ i, n: 1, p });
        else if (p.tipo === 'turno' && etiquetas.length) etiquetas[etiquetas.length - 1].n++;
      });
      const segs = pasos.map((p, i) => {
        const nuevo = p.tipo === 'turno' && (i === 0 || pasos[i - 1].turno !== p.turno);
        const cmb = porEventos ? FASES_GRUPO[(eventoDe(p) || {}).fase] === 'cmb' : false;
        const cl = ['rl-seg', p.tipo === 'turno' ? p.activo : p.tipo, cmb ? 'cmb' : '', nuevo && porEventos ? 'ini-turno' : ''].filter(Boolean).join(' ');
        const et = tituloPaso(p) + (porEventos ? ' · ' + sinMarcas(frase(p, lang)) : '');
        return `<button type="button" class="${cl}" data-i="${i}" aria-label="${esc(et)}" title="${esc(et)}"></button>`;
      }).join('');
      const nums = etiquetas.map(e => `<span class="rl-num" data-i="${e.i}" style="grid-column:${e.i + 1}/span ${e.n}">${e.p.turno}</span>`).join('');
      return `<div class="rep-linea" id="r-linea" role="group" aria-label="${esc(L.timeline)}" style="--n:${n}"><div class="rl-nums" aria-hidden="true">${nums}</div><div class="rl-segs">${segs}</div></div>`;
    }
    function htmlVida() {
      const n = pasos.length, v = pasos.map(p => (p.foto || {}).vidas || {});
      const todos = v.flatMap(x => [x.yo, x.rival]).filter(Number.isFinite);
      if (n < 2 || todos.length < 2) return '';
      const max = Math.max(20, ...todos), min = Math.min(0, ...todos), y = x => 36 - ((x - min) / (max - min || 1)) * 34;
      const linea = q => { let ult = null; const pts = []; v.forEach((x, i) => { if (Number.isFinite(x[q])) ult = x[q]; if (ult !== null) pts.push(`${(i + 0.5) * 10},${y(ult).toFixed(1)}`); }); return pts.join(' '); };
      return `<svg class="rl-vida" viewBox="0 0 ${n * 10} 38" preserveAspectRatio="none" role="img" aria-label="${esc(L.lifeGraph)}"><polyline class="rival" points="${linea('rival')}"/><polyline class="yo" points="${linea('yo')}"/><line class="ahora" id="rl-ahora" x1="0" x2="0" y1="0" y2="38"/></svg>`;
    }
    function textoHito(h) {
      const p = pasos[h.i] || {}, t = p.turno ? ` · ${u('tShort', { n: p.turno })}` : '';
      if (h.k === 'mano') return L.openHand + (h.mulligans ? ` · ${L.mulligans} ${h.mulligans}` : '');
      if (h.k === 'ataque') return L.firstAttack + t;
      if (h.k === 'baja') return L.firstLoss + t;
      if (h.k === 'vida') return `${L.life} ${nombres[h.q]} ${h.delta > 0 ? '+' : '−'}${Math.abs(h.delta)}${t}`;
      return L.end + (h.resultado ? ' · ' + (h.resultado === 'victoria' ? L.won : L.lost) : '');
    }
    function htmlHitos() {
      if (!data.hitos.length) return '';
      const icono = { mano: 'mano', ataque: 'ataca', baja: 'cruz', vida: 'vida', fin: 'flag' };
      return `<span class="rep-hitos-tit">${esc(L.highlights)}</span>` + data.hitos.map(h => `<button type="button" class="rh k-${esc(h.k)}" data-i="${+h.i}">${ICON[icono[h.k]] || ''}<span>${esc(textoHito(h))}</span></button>`).join('');
    }

    /* ---- frame ---- */
    const avisos = [!porEventos ? L.oldTurns : '', data.inferido ? L.mtgo : '', data.truncada ? L.truncated : ''].filter(Boolean);
    host.innerHTML = `<div class="mlrep"><div class="rep" id="rep" tabindex="-1"><div class="rep-rejilla">
      <div class="rep-sup"><div class="rep-cab">
        <button class="boton secundario rep-flecha" id="r-ant" aria-label="${esc(L.prev)}" title="${esc(L.prev)}"><span aria-hidden="true">‹</span><span class="rep-flecha-txt">${esc(L.prev)}</span></button>
        <div class="rep-tit"><b id="r-tit"></b><span id="r-pos"></span><span class="solo-lectores" id="r-anuncio" role="status" aria-live="polite" aria-atomic="true"></span></div>
        <button class="boton primario rep-flecha" id="r-sig" aria-label="${esc(L.next)}" title="${esc(L.next)}"><span class="rep-flecha-txt">${esc(L.next)}</span><span aria-hidden="true">›</span></button>
        ${porEventos ? `<div class="rep-play" role="group"><button class="boton secundario rep-reproducir" id="r-play" aria-pressed="false" aria-label="${esc(L.play)}" title="${esc(L.play)}">${ICON.play}</button>
          <select class="selector rep-vel" id="r-vel" aria-label="${esc(L.speed)}">${PLAY_VELOCIDADES.map(v => `<option value="${v}"${v === 1 ? ' selected' : ''}>${v}×</option>`).join('')}</select></div>` : ''}
        <div class="segmentado" id="r-vista" role="group" aria-label="${esc(L.view)}"><button data-v="tablero" class="activo">${esc(L.board)}</button><button data-v="resumen">${esc(L.summary)}</button></div>
      </div>${htmlLinea()}</div>
      <div class="rep-coach"><button class="boton secundario rep-marcar" id="r-marcar">${ICON.estrella}<span></span></button><span class="ayuda" id="r-marcar-ctx"></span></div>
      <div class="rep-vida" id="r-vida">${htmlVida()}</div>
      <div class="rep-hitos" id="r-hitos">${htmlHitos()}</div>
      ${avisos.map(a => `<p class="ayuda nota-rep">${esc(a)}</p>`).join('')}
      <div id="r-cuerpo"></div>
      <p class="ayuda rep-teclas">${esc(porEventos ? L.keys : L.keysT)}</p></div></div>
      <div class="rep-zoom-fondo" id="rep-zoom-fondo" hidden></div>
      <div class="rep-zoom" id="rep-zoom" hidden role="dialog" aria-label="Card"><div class="rep-zoom-carta" id="rep-zoom-carta"></div>
        <div class="rep-zoom-pie"><span id="rep-zoom-nombre"></span><div><button class="boton secundario" id="rep-zoom-cerrar" hidden>${esc(L.close)}</button></div></div>
        <p class="ayuda" id="rep-zoom-estado"></p></div></div>`;
    const $ = s => host.querySelector(s), $$ = s => [...host.querySelectorAll(s)];
    const segs = $$('#r-linea .rl-seg');

    /* ---- paint a step ---- */
    function pintar() {
      const p = pasos[S.i]; if (!p) return;
      $('#r-tit').textContent = tituloPaso(p);
      $('#r-pos').textContent = u('step', { i: S.i + 1, n: pasos.length }) + (p.turno ? ` · ${L.turn} ${p.turno}` : '');
      $('#r-anuncio').textContent = $('#r-pos').textContent + '. ' + sinMarcas(frase(p, lang));
      $('#r-ant').disabled = S.i === 0; $('#r-sig').disabled = S.i === pasos.length - 1;
      $$('#r-vista button').forEach(b => b.classList.toggle('activo', b.dataset.v === S.vista));
      segs.forEach((s, i) => { s.classList.toggle('actual', i === S.i); if (i === S.i) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current'); });
      const ahora = $('#rl-ahora'); if (ahora) { ahora.setAttribute('x1', (S.i + 0.5) * 10); ahora.setAttribute('x2', (S.i + 0.5) * 10); }
      $$('#r-hitos .rh').forEach(b => b.classList.toggle('actual', +b.dataset.i === S.i));
      refrescarMarcas();
      const cuerpo = $('#r-cuerpo');
      if (S.vista === 'resumen') { cuerpo.innerHTML = htmlResumen(); return; }
      const desplazada = (cuerpo.querySelector('.rep-lista') || {}).scrollTop || 0;
      const centro = p.foto ? htmlMesa(p) : `<div class="rep-paso">${porEventos ? htmlBanner(p) : ''}</div>`;
      cuerpo.innerHTML = `<div class="rep-cuerpo" data-forma="${p.foto ? 'mesa' : 'plano'}">${centro}<div class="rep-extra">${htmlExtra(p)}</div><div class="rep-lateral">${htmlCambios(p)}${htmlQuePaso(p)}</div></div>`;
      const lst = cuerpo.querySelector('.rep-lista');
      if (lst) { lst.scrollTop = desplazada; const act = lst.querySelector('.re-item.actual'); if (act) { const c = lst.getBoundingClientRect(), r = act.getBoundingClientRect(); if (r.top < c.top || r.bottom > c.bottom) lst.scrollTop += r.top - c.top - c.height / 3; } }
      if (opts.onStep) opts.onStep(S.i, p);
    }
    function refrescarMarcas() {
      const marcados = opts.marked ? opts.marked() : new Set();
      segs.forEach((s, i) => s.classList.toggle('coach', marcados.has(i)));
      const b = $('#r-marcar'), m = marcados.has(S.i);
      b.classList.toggle('hecho', m); b.querySelector('span').textContent = m ? L.marked : L.mark;
      const p = pasos[S.i];
      $('#r-marcar-ctx').textContent = tituloPaso(p) + (porEventos && p.tipo === 'turno' ? ' · ' + sinMarcas(frase(p, lang)) : '');
      b.disabled = pasos[S.i].tipo !== 'turno' && pasos[S.i].tipo !== 'mulligan' && pasos[S.i].tipo !== 'inicio';
    }
    function ir(i, auto) {
      if (!auto) pararPlay();
      S.i = Math.max(0, Math.min(pasos.length - 1, i)); S.zona = null;
      cerrarZoom(true); pintar();
    }
    function moverTurno(d) {
      const g = grupoPaso(pasos[S.i]); let j = S.i;
      if (d > 0) { while (j < pasos.length - 1 && grupoPaso(pasos[j]) === g) j++; ir(j); return; }
      while (j > 0 && grupoPaso(pasos[j - 1]) === g) j--;
      if (j === S.i && j > 0) { const g2 = grupoPaso(pasos[j - 1]); while (j > 0 && grupoPaso(pasos[j - 1]) === g2) j--; }
      ir(j);
    }

    /* ---- autoplay ---- */
    function pararPlay() {
      clearTimeout(S.play.t); S.play.on = false;
      const b = $('#r-play'); if (b) { b.setAttribute('aria-pressed', 'false'); b.innerHTML = ICON.play; b.title = L.play; b.setAttribute('aria-label', L.play); }
    }
    function tick() {
      if (!S.play.on || !host.isConnected) { pararPlay(); return; }
      if (S.i >= pasos.length - 1) { pararPlay(); return; }
      ir(S.i + 1, true);
      if (S.i >= pasos.length - 1) pararPlay(); else S.play.t = setTimeout(tick, PLAY_BASE_MS / S.play.vel);
    }
    function alternarPlay() {
      if (S.play.on) { pararPlay(); return; }
      if (S.i >= pasos.length - 1) ir(0, true);
      S.play.on = true;
      const b = $('#r-play'); b.setAttribute('aria-pressed', 'true'); b.innerHTML = ICON.pausa; b.title = L.pause; b.setAttribute('aria-label', L.pause);
      S.play.t = setTimeout(tick, PLAY_BASE_MS / S.play.vel);
    }

    /* ---- big card ---- */
    function abrirZoom(g, n, fijo, el) {
      clearTimeout(S.zoom.t);
      if (!g && !n) return;
      S.zoom = { g, n, fijo: !!fijo, el: el || S.zoom.el, t: 0 };
      const z = $('#rep-zoom');
      const c = { g, n };
      $('#rep-zoom-carta').innerHTML = `<img src="${esc(urlImg(c, 'normal'))}" data-n="${esc(n)}" data-zoom="1" alt="${esc(n)}" referrerpolicy="no-referrer">`;
      $('#rep-zoom-nombre').textContent = n;
      $('#rep-zoom-estado').textContent = '';
      $('#rep-zoom-cerrar').hidden = !fijo;
      z.hidden = false; z.classList.toggle('fijo', !!fijo); $('#rep-zoom-fondo').hidden = !fijo;
      if (!fijo && el) {
        const r = el.getBoundingClientRect(), w = 300, h = 460;
        let x = r.right + 12; if (x + w > innerWidth - 8) x = Math.max(8, r.left - w - 12);
        const y = Math.max(8, Math.min(innerHeight - h - 8, r.top - h / 3));
        z.style.left = x + 'px'; z.style.top = y + 'px';
      }
      if (fijo) $('#rep-zoom-cerrar').focus();
    }
    function cerrarZoom(todo) {
      clearTimeout(S.zoom.t);
      const z = $('#rep-zoom'); if (!z || (S.zoom.fijo && !todo)) return;
      const el = S.zoom.fijo ? S.zoom.el : null;
      z.hidden = true; $('#rep-zoom-fondo').hidden = true; z.classList.remove('fijo'); S.zoom.fijo = false;
      if (el && el.isConnected) el.focus({ preventScroll: true });
    }

    /* ---- events ---- */
    const onClick = e => {
      const t = e.target;
      if (t.closest('#r-ant')) return ir(S.i - 1);
      if (t.closest('#r-sig')) return ir(S.i + 1);
      if (t.closest('#r-play')) return alternarPlay();
      if (t.closest('#r-marcar')) { if (opts.onMark) opts.onMark(S.i, pasos[S.i]); refrescarMarcas(); return; }
      if (t.closest('#rep-zoom-cerrar') || t.closest('#rep-zoom-fondo')) return cerrarZoom(true);
      const v = t.closest('#r-vista button[data-v]'); if (v) { S.vista = v.dataset.v; return pintar(); }
      const salto = t.closest('#r-linea [data-i], #r-hitos [data-i], .re-item button[data-i]'); if (salto) return ir(+salto.dataset.i);
      const tr = t.closest('tr[data-i]'); if (tr) { S.vista = 'tablero'; return ir(+tr.dataset.i); }
      const z = t.closest('[data-zona]'); if (z) { S.zona = S.zona === z.dataset.zona ? null : z.dataset.zona; return pintar(); }
      const c = t.closest('.cp[data-n], .rcb[data-n]'); if (c) abrirZoom(+c.dataset.g, c.dataset.n, true, c);
    };
    const onOver = e => { const c = e.target.closest && e.target.closest('#r-cuerpo .cp[data-n], #r-cuerpo .rcb[data-n]'); if (c && !S.zoom.fijo) { clearTimeout(S.zoom.t); S.zoom.t = setTimeout(() => abrirZoom(+c.dataset.g, c.dataset.n, false, c), RETRASO_ZOOM_MS); } };
    const onOut = e => { if (e.target.closest && e.target.closest('#r-cuerpo .cp[data-n], #r-cuerpo .rcb[data-n]') && !S.zoom.fijo) cerrarZoom(); };
    const onChange = e => { if (e.target.id === 'r-vel') { S.play.vel = +e.target.value || 1; if (S.play.on) { clearTimeout(S.play.t); S.play.t = setTimeout(tick, PLAY_BASE_MS / S.play.vel); } } };
    // image fallbacks: by id, then by name; if Scryfall has neither, the drawn card stays
    const onError = e => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !host.contains(img)) return;
      if (!img.dataset.fb && img.dataset.n) { img.dataset.fb = '1'; img.src = urlNombre(img.dataset.n, img.dataset.zoom ? 'normal' : 'small'); return; }
      if (img.dataset.zoom) $('#rep-zoom-estado').textContent = L.noImg;
      img.remove();
    };
    const onKey = e => {
      if (activo !== api) return;
      if (e.key === 'Escape' && S.zoom.fijo) { e.preventDefault(); cerrarZoom(true); return; }
      if (S.zoom.fijo || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
      const r = host.getBoundingClientRect();
      if (r.bottom < 80 || r.top > innerHeight - 80 || !host.offsetParent) return;   // only while the viewer is on screen
      const paso = e.shiftKey ? moverTurno : d => ir(S.i + d);
      if (e.key === 'ArrowLeft') { e.preventDefault(); paso(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); paso(1); }
    };
    host.addEventListener('click', onClick); host.addEventListener('mouseover', onOver); host.addEventListener('mouseout', onOut);
    host.addEventListener('change', onChange); host.addEventListener('error', onError, true); document.addEventListener('keydown', onKey);

    const api = {
      go(i) { ir(i); },
      step() { return S.i; },
      refresh() { refrescarMarcas(); },
      destroy() {
        pararPlay(); host.removeEventListener('click', onClick); host.removeEventListener('mouseover', onOver); host.removeEventListener('mouseout', onOut);
        host.removeEventListener('change', onChange); host.removeEventListener('error', onError, true); document.removeEventListener('keydown', onKey);
        host.innerHTML = ''; if (activo === api) activo = null;
      }
    };
    activo = api;
    pintar();
    return api;
  }

  window.ReplayView = { mount, frase: (p, lang) => sinMarcas(frase(p, lang)), tituloPaso: null };
})();
