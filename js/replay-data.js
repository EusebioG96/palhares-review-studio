/* Builds the step-by-step replay of one game from a .manalab file.
   Port of ManaLab's manalab_eventos.py, manalab_repeticion.py and manalab_app_repeticion.py (the "one step per event" mode,
   with the "one step per turn" mode as a fallback for games saved by older versions). Pure functions: no DOM. */
(function () {
  'use strict';

  const LADOS = ['yo', 'rival'];
  // diff key -> path inside the board state
  const LISTAS = { mano: ['mano'], pila: ['pila'], cy: ['campo_yo'], cr: ['campo_rival'], gy: ['cementerio', 'yo'], gr: ['cementerio', 'rival'], ey: ['exilio', 'yo'], er: ['exilio', 'rival'] };
  const CAMPOS_CARTAS = ['mano', 'pila', 'campo_yo', 'campo_rival'];
  const TIPOS_MUERTE = { SBA_Damage: 'muere', SBA_ZeroToughness: 'muere', Destroy: 'destruida', Sacrifice: 'sacrificada', Countered: 'anulada', Exile: 'exiliada', Return: 'mano', Discard: 'descartada' };
  // the action name in a replay line -> its key (inverse of ManaLab's ACCIONES_ZONA)
  const VERBO = { 'juega tierra': 'PlayLand', 'lanza': 'CastSpell', 'es anulada': 'Countered', 'es destruida': 'Destroy', 'muere por daño': 'SBA_Damage', 'muere (resistencia 0)': 'SBA_ZeroToughness', 'es sacrificada': 'Sacrifice', 'es exiliada': 'Exile', 'se descarta': 'Discard', 'va al cementerio desde la biblioteca': 'Mill', 'vuelve a la mano': 'Return', 'roba': 'Draw' };
  const RE_TURNO = /^— Turno (\d+) \((yo|rival)\) —$/;
  const UMBRAL_VIDA = 5;      // life swing in one turn worth a key-moment chip
  const MAX_VAIVENES = 3;
  const MAX_CAMBIOS = 24;
  const MAX_EVENTOS = 4000;
  const ANTES_DEL_DANIO = new Set(['up', 'dr', 'm1', 'bc', 'da', 'db']);

  const entero = v => Number.isInteger(v);
  const copia = o => JSON.parse(JSON.stringify(o));

  /* ---------------- board state and diffs (manalab_eventos.py) ---------------- */
  function listaDe(estado, ruta) {
    let x = estado;
    for (const k of ruta) x = x && typeof x === 'object' ? x[k] : undefined;
    return Array.isArray(x) ? x : [];
  }
  function ponerLista(estado, ruta, lista) {
    let x = estado;
    for (const k of ruta.slice(0, -1)) { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; x = x[k]; }
    x[ruta[ruta.length - 1]] = lista;
  }
  // same order as ManaLab's board photo: creatures, then the rest, lands last; by name
  function ordenCampo(a, b) {
    const ka = [a.tierra ? 1 : 0, a.criatura ? 0 : 1, a.n || ''], kb = [b.tierra ? 1 : 0, b.criatura ? 0 : 1, b.n || ''];
    for (let i = 0; i < 3; i++) { if (ka[i] < kb[i]) return -1; if (ka[i] > kb[i]) return 1; }
    return 0;
  }
  function aplicarLista(lista, d) {
    if (d['=']) return copia(d['=']);
    const menos = new Set(d['-'] || []), cambios = d['~'] || {};
    const salida = [];
    for (let c of lista) {
      if (menos.has(c.i)) continue;
      const p = cambios[String(c.i)];
      if (p) { c = Object.assign({}, c); for (const [k, v] of Object.entries(p)) { if (v === null) delete c[k]; else c[k] = v; } }
      salida.push(c);
    }
    for (const c of d['+'] || []) salida.push(copia(c));
    return salida;
  }
  function aplicarDiff(estado, d) {
    estado = estado || {};
    const nuevo = { vidas: Object.assign({}, estado.vidas || {}), zonas: {} };
    for (const q of LADOS) nuevo.zonas[q] = Object.assign({}, (estado.zonas || {})[q] || {});
    for (const k of CAMPOS_CARTAS) nuevo[k] = listaDe(estado, [k]).slice();
    for (const k of ['cementerio', 'exilio']) { nuevo[k] = {}; for (const q of LADOS) nuevo[k][q] = listaDe(estado, [k, q]).slice(); }
    for (const [q, v] of Object.entries(d.v || {})) nuevo.vidas[q] = v;
    for (const [q, cambios] of Object.entries(d.z || {})) {
      if (!nuevo.zonas[q]) continue;
      for (const [k, v] of Object.entries(cambios)) { if (v === null) delete nuevo.zonas[q][k]; else nuevo.zonas[q][k] = v; }
    }
    for (const [clave, ruta] of Object.entries(LISTAS)) if (d[clave]) ponerLista(nuevo, ruta, aplicarLista(listaDe(nuevo, ruta), d[clave]));
    nuevo.campo_yo.sort(ordenCampo); nuevo.campo_rival.sort(ordenCampo);
    return nuevo;
  }
  // board state after each stored event, applying each one's diff in turn (from an empty board); null if one doesn't fit
  function estadosDeEventos(registros) {
    let estado = null; const salida = [];
    try {
      for (const r of registros) {
        estado = aplicarDiff(estado, r.d || {});
        const zy = estado.zonas.yo || (estado.zonas.yo = {});
        if (!entero(zy.mano)) zy.mano = (estado.mano || []).length;   // after a mulligan the hand comes without counters
        salida.push(estado);
      }
    } catch (e) { return null; }
    return salida;
  }

  /* ---------------- events (manalab_app_repeticion.py) ---------------- */
  // "yo lanza: X", "vida rival: 20 → 18"... -> the event the viewer paints. Targets keep "yo"/"rival": the viewer names them.
  function eventoDeLinea(linea) {
    let m = /^vida (yo|rival): (-?\d+) → (-?\d+)$/.exec(linea);
    if (m) return { q: m[1], tipo: 'vida', vida: [+m[2], +m[3]] };
    m = /^(yo|rival) (apunta|daño|habilidad|ataca con|bloquea|crea ficha): (.+)$/.exec(linea);
    if (m) {
      const [, q, tipo, resto] = m;
      const k = resto.indexOf(' → ');
      const carta = k >= 0 ? resto.slice(0, k) : resto;
      let objetivo = k >= 0 ? resto.slice(k + 3) : '';
      const cant = / \((\d+)\)$/.exec(objetivo);
      if (cant) objetivo = objetivo.slice(0, cant.index);
      return { q, tipo, carta, objetivo, cantidad: cant ? +cant[1] : null };
    }
    m = /^(yo|rival) (.+?): (.+)$/.exec(linea);
    if (m && VERBO[m[2]]) return { q: m[1], tipo: VERBO[m[2]], carta: m[3] };
    return { q: '', tipo: 'otro', texto: linea };
  }
  function eventoDeRegistro(r, lineas) {
    let e;
    if (r.l !== undefined && r.l !== null) {
      const linea = lineas[r.l] || '';
      const m = RE_TURNO.exec(linea);
      if (m) e = { q: m[2], tipo: 'inicio_turno', turno: +m[1] };
      else {
        e = eventoDeLinea(linea);
        if (e.tipo === 'Return' && r.a && r.a !== 'mano') e.zona = r.a;   // Arena also calls reanimating "Return"
      }
    } else {
      e = { q: r.q || '', tipo: r.k, carta: r.c || '' };
      if (r.k === 'zona') e.zona = r.a || '';
      else if (r.k === 'contador') e.x = r.x || 0;
    }
    if (r.h) e.hab = 1;
    e.fase = r.f || '';
    if (r.fi) e.fi = 1;
    if (r.gi) e.gi = 1;
    if (Array.isArray(r.i)) e.ids = r.i;
    return e;
  }
  function fotoDeMano(mano) {
    const cartas = mano.map(([g, n]) => ({ n: String(n).slice(0, 80), g }));
    return { vidas: {}, mano: cartas, pila: [], campo_yo: [], campo_rival: [], zonas: { yo: { mano: cartas.length }, rival: {} }, cementerio: { yo: [], rival: [] }, exilio: { yo: [], rival: [] } };
  }
  function manosValidas(brutas) {
    return (Array.isArray(brutas) ? brutas.slice(0, 8) : []).map(m => (Array.isArray(m) ? m.slice(0, 12) : [])
      .filter(c => Array.isArray(c) && c.length === 2 && entero(c[0]) && typeof c[1] === 'string').map(c => [c[0], c[1]]));
  }
  function alFondo(bruto) {
    return (Array.isArray(bruto) ? bruto.slice(0, 8) : []).filter(c => Array.isArray(c) && c.length === 2 && typeof c[1] === 'string' && c[1].trim()).map(c => c[1].slice(0, 80));
  }
  function expandir(lista) {
    const out = [];
    for (const s of lista || []) { const m = /^(\d+)x\s+(.+)$/.exec(String(s).trim()); if (m) for (let i = 0; i < +m[1]; i++) out.push(m[2]); else out.push(String(s)); }
    return out;
  }

  function pasoInicio(f, det, manos) {
    const mulligans = +f.mulligans || 0;
    const p = { tipo: 'inicio', eventos: [], foto: manos.length ? fotoDeMano(manos[0]) : null,
      mano_inicial: expandir(f.mano_inicial), mano_final: expandir(f.mano_final), mulligans, turno_inicial: f.turno || '' };
    const fondo = mulligans ? alFondo(det.al_fondo) : [];
    if (fondo.length) p.al_fondo = fondo;
    return p;
  }
  function pasoFinal(f, det, foto) {
    return { tipo: 'final', resultado: f.resultado || '', motivo: f.motivo || '', eventos: [], foto,
      vidas: det.vidas_finales && typeof det.vidas_finales === 'object' ? det.vidas_finales : {}, clave: 'FIN' };
  }

  // one step per event: initial hand, one per mulligan, one per event, and the end
  function pasosDeEventos(f, det, lineas, items) {
    const manos = manosValidas(det.manos);
    const pasos = [pasoInicio(f, det, manos)];
    const mulligans = +f.mulligans || 0, ultimo = Math.min(mulligans, manos.length - 1);
    for (let k = 1; k <= ultimo; k++) {
      pasos.push({ tipo: 'mulligan', turno: 0, activo: 'yo', eventos: [{ q: 'yo', tipo: 'mulligan', n: k }], foto: fotoDeMano(manos[k]), clave: `T0e${k}`, n_evento: k });
      if (k === ultimo && pasos[0].al_fondo) pasos[pasos.length - 1].al_fondo = pasos[0].al_fondo;
    }
    let turno = 0, activo = '', ordinal = pasos.length - 1;
    for (const [r, estado] of items) {
      const e = eventoDeRegistro(r, lineas);
      const parte = typeof r.pa === 'string' ? r.pa : '';
      if (e.tipo === 'inicio_turno') { turno = e.turno; activo = e.q; ordinal = 0; } else if (!parte) ordinal++;
      pasos.push({ tipo: 'turno', turno, activo, fase: '', eventos: [e], foto: copia(Object.assign({}, estado, { turno, activo, fase: e.fase || null })),
        clave: parte ? `T${turno}e${ordinal + 1}${parte}` : `T${turno}e${ordinal}`, n_evento: parte ? ordinal + 1 : ordinal });
    }
    const fotos = Array.isArray(det.fotos) ? det.fotos : [];
    const final = [...fotos].reverse().find(x => x && x.final);
    const ultimaFoto = pasos[pasos.length - 1].foto;
    pasos.push(pasoFinal(f, det, final ? copia(final) : (ultimaFoto ? copia(ultimaFoto) : null)));
    return pasos;
  }

  /* ---------------- older games: one step per turn ---------------- */
  function pasosPorTurnos(f, det, lineas) {
    const fotos = (Array.isArray(det.fotos) ? det.fotos : []).filter(x => x && typeof x === 'object');
    const porTurno = {};
    for (const x of fotos) if (!x.final && x.turno != null && !(x.turno in porTurno)) porTurno[x.turno] = x;
    const final = [...fotos].reverse().find(x => x.final) || null;
    const finTurno = {};
    for (const m of Array.isArray(det.momentos) ? det.momentos : []) if (m && m.k === 'fin' && m.foto) finTurno[m.turno] = m.foto;
    const pasos = [pasoInicio(f, det, manosValidas(det.manos))];
    for (const linea of lineas) {
      const m = RE_TURNO.exec(linea);
      if (m) pasos.push({ tipo: 'turno', turno: +m[1], activo: m[2], eventos: [], foto: null });
      else if (pasos.length > 1) pasos[pasos.length - 1].eventos.push(eventoDeLinea(linea));
    }
    const turnos = pasos.filter(x => x.tipo === 'turno');
    turnos.forEach((x, i) => {
      const sig = i + 1 < turnos.length ? turnos[i + 1].turno : null;
      const f2 = finTurno[x.turno] || (sig !== null ? porTurno[sig] : final);
      x.foto = f2 ? copia(f2) : null;
      x.clave = `T${x.turno}`;
    });
    pasos.push(pasoFinal(f, det, final ? copia(final) : null));
    return pasos;
  }

  /* ---------------- what changed in each step (manalab_repeticion.py) ---------------- */
  function inventario(f) {
    const inv = new Map();
    if (!f) return inv;
    const poner = (zona, lado, cartas) => { for (const c of Array.isArray(cartas) ? cartas : []) if (c && entero(c.i)) inv.set(c.i, [zona, zona === 'pila' ? c.q : lado, c]); };
    poner('mano', 'yo', f.mano); poner('pila', null, f.pila); poner('campo', 'yo', f.campo_yo); poner('campo', 'rival', f.campo_rival);
    for (const zona of ['cementerio', 'exilio']) for (const lado of LADOS) poner(zona, lado, (f[zona] || {})[lado]);
    return inv;
  }
  function cambiosEntre(previa, ahora, evento) {
    if (!previa) return [[], []];
    const a = inventario(previa), b = inventario(ahora);
    let libres = [...a.entries()].filter(([i, v]) => !b.has(i) || b.get(i)[0] !== v[0]);
    const cambios = [], salidas = [];
    const muerte = [TIPOS_MUERTE[(evento || {}).tipo], (evento || {}).carta];
    for (const [i, [zona, lado, c]] of b) {
      if (a.has(i) && a.get(i)[0] === zona) continue;
      let origen = null;
      if (a.has(i)) { origen = a.get(i); libres = libres.filter(x => x[0] !== i); } else {
        for (let k = 0; k < libres.length; k++) {
          const [j, [z0, l0, c0]] = libres[k];
          if (c0.g === c.g && c.g != null && (l0 === lado || zona === 'pila' || z0 === 'pila') && (!b.has(j) || b.get(j)[0] !== z0)) { origen = libres.splice(k, 1)[0][1]; break; }
        }
      }
      const de = origen ? origen[0] : '';
      c.nuevo = 1;
      let t = { campo: 'entra', pila: 'pila' }[zona] || null;
      if (zona === 'mano') t = !de && lado === 'yo' ? 'roba' : 'mano';
      else if (zona === 'cementerio' || zona === 'exilio') t = de === 'campo' ? 'sale' : zona === 'cementerio' ? 'cem' : 'exi';
      if (!t || (t === 'mano' && lado === 'rival')) continue;
      const entrada = { t, n: c.n, g: c.g, q: lado || '', de, a: zona };
      if (c.hab) entrada.hab = 1;
      if (t === 'sale' && muerte[0] && muerte[1] === c.n) entrada.motivo = muerte[0];
      cambios.push(entrada);
      if (t === 'sale') salidas.push({ n: c.n, g: c.g, q: lado || '' });
    }
    for (const [j, [zona, lado, c]] of libres) if (zona === 'campo' && !b.has(j)) {
      cambios.push({ t: 'sale', n: c.n, g: c.g, q: lado || '', de: 'campo', a: '' });
      salidas.push({ n: c.n, g: c.g, q: lado || '' });
    }
    return [cambios.slice(0, MAX_CAMBIOS), salidas.slice(0, MAX_CAMBIOS)];
  }
  const nombres = t => String(t || '').split(',').map(x => x.trim()).filter(Boolean);
  function todasLasCartas(foto) {
    const out = [];
    for (const k of CAMPOS_CARTAS) for (const c of foto[k] || []) if (c && typeof c === 'object') out.push(c);
    for (const z of ['cementerio', 'exilio']) for (const l of Object.values(foto[z] || {})) for (const c of l || []) out.push(c);
    return out;
  }
  function marcarFoco(foto, ids, noms) {
    if (!foto) return;
    const cartas = todasLasCartas(foto), setIds = new Set(ids || []), setN = new Set(noms || []);
    let enc = setIds.size ? cartas.filter(c => setIds.has(c.i)) : [];
    if (!enc.length && setN.size) enc = cartas.filter(c => setN.has(c.n));
    for (const c of enc) c.foco = 1;
  }
  function danioPorNombre(eventos) {
    const s = {};
    for (const e of eventos) if (e.tipo === 'daño' && e.cantidad && e.objetivo) for (const n of String(e.objetivo).split(', ')) s[n] = (s[n] || 0) + e.cantidad;
    return s;
  }
  function marcarPasos(pasos) {
    let previa = null;
    for (const p of pasos) {
      p.cambios = []; p.salidas = [];
      if (p.tipo !== 'turno' || !p.foto) continue;
      const e = (p.eventos || [{}])[0] || {};
      [p.cambios, p.salidas] = cambiosEntre(previa, p.foto, e);
      marcarFoco(p.foto, e.ids, e.tipo !== 'daño' && e.tipo !== 'apunta' ? nombres(e.carta) : []);
      const d = danioPorNombre([e]);
      for (const lado of ['campo_yo', 'campo_rival']) for (const c of p.foto[lado] || []) if (d[c.n] && c.criatura && !c.danio_recibido) c.danio_recibido = d[c.n];
      previa = p.foto;
    }
  }

  function resumenDeTurnos(pasos) {
    const turnos = [], por = {};
    pasos.forEach((p, i) => {
      if (p.tipo !== 'turno') return;
      let t = por[p.turno];
      if (!t) { t = por[p.turno] = { turno: p.turno, activo: p.activo, i, tierras: { yo: 0, rival: 0 }, lanza: { yo: [], rival: [] }, ataca: [], vida: { yo: 0, rival: 0 }, muertes: { yo: [], rival: [] } }; turnos.push(t); }
      for (const e of p.eventos || []) {
        const q = e.q;
        if (q !== 'yo' && q !== 'rival') continue;
        if (e.tipo === 'PlayLand') t.tierras[q]++;
        else if (e.tipo === 'CastSpell' && e.carta) t.lanza[q].push(e.carta);
        else if (e.tipo === 'ataca con') t.ataca.push(...nombres(e.carta));
        else if (e.tipo === 'vida' && e.vida) t.vida[q] += e.vida[1] - e.vida[0];
        else if (['SBA_Damage', 'SBA_ZeroToughness', 'Destroy', 'Sacrifice'].includes(e.tipo) && e.carta) t.muertes[q].push(e.carta);
      }
      t.fin = i;
    });
    return turnos;
  }
  function momentosClave(pasos) {
    const hitos = [];
    if (pasos.length && pasos[0].tipo === 'inicio' && (pasos[0].mano_inicial.length || (pasos[0].foto && pasos[0].foto.mano.length))) hitos.push({ i: 0, k: 'mano', mulligans: pasos[0].mulligans });
    let ataque = null, baja = null; const vaivenes = [], grupos = {};
    let enCampo = new Set();
    pasos.forEach((p, i) => {
      const delta = { yo: 0, rival: 0 }, antes = enCampo;
      if (p.foto) enCampo = new Set([...(p.foto.campo_yo || []), ...(p.foto.campo_rival || [])].map(c => c.i).filter(x => x != null));
      for (const e of p.eventos || []) {
        if (e.tipo === 'zona' && e.zona === 'cementerio' && e.carta && !baja && (e.ids || []).some(x => antes.has(x))) baja = { i, k: 'baja', q: e.q, carta: e.carta };
        if (e.tipo === 'ataca con' && !ataque) ataque = { i, k: 'ataque', q: e.q };
        else if (['SBA_Damage', 'SBA_ZeroToughness', 'Destroy', 'Sacrifice'].includes(e.tipo) && !baja && e.carta) baja = { i, k: 'baja', q: e.q, carta: e.carta };
        else if (e.tipo === 'vida' && e.vida && e.q in delta) delta[e.q] += e.vida[1] - e.vida[0];
      }
      if (p.n_evento != null && p.tipo === 'turno') {
        const g = grupos[p.turno] || (grupos[p.turno] = { yo: 0, rival: 0 });
        for (const q of LADOS) if (delta[q]) { g[q] += delta[q]; g[q + '_i'] = i; }
        return;
      }
      for (const q of LADOS) if (Math.abs(delta[q]) >= UMBRAL_VIDA) vaivenes.push({ i, k: 'vida', q, delta: delta[q] });
    });
    for (const g of Object.values(grupos)) for (const q of LADOS) if (Math.abs(g[q]) >= UMBRAL_VIDA) vaivenes.push({ i: g[q + '_i'], k: 'vida', q, delta: g[q] });
    if (ataque) hitos.push(ataque);
    if (baja) hitos.push(baja);
    hitos.push(...vaivenes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, MAX_VAIVENES));
    if (pasos.length && pasos[pasos.length - 1].tipo === 'final') hitos.push({ i: pasos.length - 1, k: 'fin', resultado: pasos[pasos.length - 1].resultado });
    return hitos.sort((a, b) => a.i - b.i);
  }

  /* ---------------- entry point ---------------- */
  // raw = {fila, detalle} of one game, as stored by manalab.js. Returns {ok, pasos, turnos, hitos, modo, mtgo} or {ok:false, msg}
  function construir(raw) {
    try {
      const f = (raw && raw.fila) || {}, det = (raw && raw.detalle) || {};
      const lineas = Array.isArray(det.linea) ? det.linea.filter(x => typeof x === 'string') : [];
      const fotos = Array.isArray(det.fotos) ? det.fotos : [];
      if (!lineas.length && !fotos.length) return { ok: false, msg: 'noReplay' };
      let pasos = null, modo = 'turnos';
      const regs = Array.isArray(det.eventos) && det.eventos.length <= MAX_EVENTOS ? det.eventos : null;
      if (lineas.length && det.eventos_v && regs && regs.length && regs.every(r => r && typeof r === 'object' && (r.l == null || (entero(r.l) && r.l < lineas.length)))) {
        const estados = estadosDeEventos(regs);
        if (estados) { pasos = pasosDeEventos(f, det, lineas, regs.map((r, i) => [r, estados[i]])); modo = 'eventos'; }
      }
      if (!pasos) pasos = pasosPorTurnos(f, det, lineas);
      marcarPasos(pasos);
      pasos.forEach(p => { if (!p.clave) p.clave = p.tipo === 'inicio' ? 'T0' : p.tipo === 'final' ? 'FIN' : `T${p.turno}`; });
      const turnos = resumenDeTurnos(pasos);
      return { ok: true, pasos, turnos, hitos: momentosClave(pasos), modo, mtgo: det.plataforma === 'mtgo' || /mtgo/i.test(f.plataforma || ''),
        truncada: !!det.truncada, inferido: det.plataforma === 'mtgo' && !!det.inferido };
    } catch (e) {
      return { ok: false, msg: 'badReplay' };
    }
  }

  window.ReplayData = { construir, eventoDeLinea, aplicarDiff, ANTES_DEL_DANIO };
})();
