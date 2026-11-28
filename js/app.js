import { Chess } from '../lib/chess.js';
import { Engine, EnginePool } from './engine.js';
import { classify, TAGS, ORDEM, winp, evalTxt, pvSan, NOME } from './analysis.js';
import { fromPGN, fromLink, fromPub, listGames, parseLink, hasLocalServer } from './games.js';
import { addMistakesFromReview } from './themes.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_IMG = c => `pieces/${c === c.toUpperCase() ? 'w' : 'b'}${c.toUpperCase()}.svg`;

let OPENINGS = null;
let G = null, R = null, cur = 0, flipped = false;
let mode = 'main';              // main | var | retry
let VAR = null;                 // {fens, sans, ucis, idx, base}
let RETRY = null;               // {ply, solved, msg}
let sel = null, drag = null, showBestArrow = false;
let pool = null, runToken = 0;
let live = null, liveToken = 0, liveBusy = Promise.resolve(), liveLines = null, liveFen = null;

const icon = (t, small) => `<span class="ic ${small ? 's' : ''}" style="background:${TAGS[t].cor}">${TAGS[t].sym}</span>`;
function toast(msg) { const t = $('#toast'); t.innerHTML = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 5000); }
function fmtClock(s) { if (s == null) return ''; if (s < 20) return (Math.floor(s / 60)) + ':' + (s % 60).toFixed(1).padStart(4, '0'); s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
const nick = () => ($('#nick').value || '').trim();

/* ======================= tamanho do tabuleiro ======================= */
function sizeBoard() {
  const mobile = innerWidth <= 1000;
  const bs = mobile ? Math.min(document.documentElement.clientWidth - 40, 640) : Math.max(320, Math.min(innerHeight - 160, innerWidth - 520));
  document.documentElement.style.setProperty('--bs', Math.floor(bs / 8) * 8 + 'px');
}
addEventListener('resize', () => { sizeBoard(); if (G) render(); });

/* ======================= tabuleiro ======================= */
function sqXY(sq) { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return flipped ? [(7 - f) * 100, r * 100] : [f * 100, (7 - r) * 100]; }
function xySq(x, y) { let f = Math.floor(x / 100), r = 7 - Math.floor(y / 100); if (flipped) { f = 7 - f; r = 7 - r; } if (f < 0 || f > 7 || r < 0 || r > 7) return null; return String.fromCharCode(97 + f) + (r + 1); }
function parseFen(fen) { const o = {}; fen.split(' ')[0].split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { o[String.fromCharCode(97 + f) + (8 - i)] = ch; f++; } } }); return o; }
function arrowSvg(u, color, w = 15, op = .8) {
  const [x1, y1] = sqXY(u.slice(0, 2)), [x2, y2] = sqXY(u.slice(2, 4));
  const ax = x1 + 50, ay = y1 + 50, bx = x2 + 50, by = y2 + 50, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const hx = bx - ux * 32, hy = by - uy * 32, h = w * 1.9;
  return `<g opacity="${op}"><line x1="${ax + ux * 18}" y1="${ay + uy * 18}" x2="${hx}" y2="${hy}" stroke="${color}" stroke-width="${w}" stroke-linecap="butt"/><polygon points="${bx - ux * 6},${by - uy * 6} ${hx + px * h},${hy + py * h} ${hx - px * h},${hy - py * h}" fill="${color}"/></g>`;
}
function drawBoard({ fen, last = null, tag = null, arrows = [], targets = [], hide = null }) {
  const P = parseFen(fen); let s = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) s += `<rect x="${f * 100}" y="${r * 100}" width="100" height="100" fill="${(r + f) % 2 ? 'var(--dark)' : 'var(--light)'}"/>`;
  const hl = (sq, col, op) => { const [x, y] = sqXY(sq); s += `<rect x="${x}" y="${y}" width="100" height="100" fill="${col}" opacity="${op}"/>`; };
  if (last) { const col = tag && ['imprecisao', 'erro', 'capivarada', 'perdida', 'brilhante', 'otimo'].includes(tag) ? TAGS[tag].cor : 'var(--hl)'; hl(last.slice(0, 2), col, .5); hl(last.slice(2, 4), col, .55); }
  if (sel) hl(sel, '#f5f682', .7);
  // check
  const c = new Chess(fen); if (c.inCheck()) { const k = Object.entries(P).find(([q, p]) => p === (c.turn() === 'w' ? 'K' : 'k')); if (k) { const [x, y] = sqXY(k[0]); s += `<circle cx="${x + 50}" cy="${y + 50}" r="48" fill="url(#chk)"/>`; } }
  for (let i = 0; i < 8; i++) {
    const file = String.fromCharCode(97 + (flipped ? 7 - i : i)), rank = flipped ? i + 1 : 8 - i;
    s += `<text x="${i * 100 + 95}" y="794" font-size="17" font-weight="700" text-anchor="end" fill="${i % 2 ? 'var(--dark)' : 'var(--light)'}">${file}</text>`;
    s += `<text x="4" y="${i * 100 + 19}" font-size="17" font-weight="700" fill="${i % 2 ? 'var(--light)' : 'var(--dark)'}">${rank}</text>`;
  }
  for (const [sq, p] of Object.entries(P)) { if (sq === hide) continue; const [x, y] = sqXY(sq); s += `<image x="${x}" y="${y}" width="100" height="100" href="${PIECE_IMG(p)}"/>`; }
  for (const t of targets) { const [x, y] = sqXY(t); s += P[t] ? `<circle cx="${x + 50}" cy="${y + 50}" r="44" fill="none" stroke="#0003" stroke-width="10"/>` : `<circle cx="${x + 50}" cy="${y + 50}" r="16" fill="#0003"/>`; }
  for (const a of arrows) if (a && a[0]) s += arrowSvg(a[0], a[1], a[2], a[3]);
  if (tag && last) { const [x, y] = sqXY(last.slice(2, 4)); const t = TAGS[tag]; const ex = x > 650 ? 58 : 66;
    s += `<g transform="translate(${x + ex},${y - 8})"><circle cx="19" cy="19" r="19" fill="${t.cor}" stroke="#fff" stroke-width="2.5"/><text x="19" y="${t.sym === '👍' || t.sym === '📖' ? 26 : 26}" font-size="${t.sym.length > 1 && t.sym !== '👍' && t.sym !== '📖' ? 17 : 19}" font-weight="900" text-anchor="middle" fill="#fff">${t.sym}</text></g>`; }
  s += `<g id="dragLayer"></g><defs><radialGradient id="chk"><stop offset="0" stop-color="#ff0000"/><stop offset=".5" stop-color="#e70000" stop-opacity=".9"/><stop offset="1" stop-color="#a00" stop-opacity="0"/></radialGradient></defs>`;
  $('#board').innerHTML = s;
}
function setEval(cp, mate) {
  let pct = mate != null ? (mate === 0 ? (cp > 0 ? 100 : 0) : (mate > 0 ? 100 : 0)) : winp(cp);
  pct = Math.max(2, Math.min(98, pct)); if (mate != null) pct = mate > 0 || (mate === 0 && cp > 0) ? 100 : 0;
  const bar = $('#evalbar'); bar.classList.toggle('flip', flipped);
  $('#evalfill').style.height = pct + '%';
  const t = $('#evaltxt'); t.textContent = evalTxt(cp, mate).replace('+', '');
  const whiteAhead = cp >= 0; const atBottom = whiteAhead !== flipped;
  t.style.top = atBottom ? '' : '6px'; t.style.bottom = atBottom ? '6px' : ''; t.style.color = whiteAhead ? '#312e2b' : '#fff';
}

/* ======================= estado atual ======================= */
const fenAt = i => G.fens[i];
function curFen() { if (mode === 'var') return VAR.fens[VAR.idx]; if (mode === 'retry') return RETRY.fen; return fenAt(cur); }
function legalFrom(fen, sq) { try { return new Chess(fen).moves({ square: sq, verbose: true }); } catch { return []; } }

function material(fen) {
  const P = Object.values(parseFen(fen)); const init = { p: 8, n: 2, b: 2, r: 2, q: 1 }; const v = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const out = { w: { caps: '', pts: 0 }, b: { caps: '', pts: 0 } };
  const glyph = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };
  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    const W = P.filter(x => x === t.toUpperCase()).length, B = P.filter(x => x === t).length;
    out.w.caps += glyph[t].repeat(Math.max(0, init[t] - B)); out.b.caps += glyph[t].repeat(Math.max(0, init[t] - W));
    out.w.pts += W * v[t]; out.b.pts += B * v[t];
  }
  return out;
}
function playerBar(color) {
  const h = G.headers; const name = color === 'w' ? h.White : h.Black, elo = color === 'w' ? h.WhiteElo : h.BlackElo;
  const fen = curFen(); const M = material(fen); const diff = M[color].pts - M[color === 'w' ? 'b' : 'w'].pts;
  let clk = null;
  if (mode !== 'var') { const upto = mode === 'retry' ? RETRY.ply - 1 : cur; for (let i = upto; i > 0; i--) { const m = G.moves[i - 1]; if (m.color === color && G.clocks[i - 1] != null) { clk = G.clocks[i - 1]; break; } }
    if (clk == null && G.clocks.length) { const tc = String(h.TimeControl || ''); const base = parseFloat(tc.split('+')[0]); if (base && !tc.includes('/')) clk = base; } }
  const turn = fen.split(' ')[1] === color;
  return `<div class="av ${color}">${(name || '?')[0].toUpperCase()}</div><div><div class="nm">${name || '?'}<span class="rt">${elo ? '(' + elo + ')' : ''}</span></div><div class="cap">${M[color].caps}${diff > 0 ? ' +' + diff : ''}</div></div>` +
    (clk != null ? `<div class="clk ${turn ? 'on' : ''} ${clk < 10 ? 'low' : ''}">${fmtClock(clk)}</div>` : '');
}

/* ======================= render ======================= */
function render() {
  if (!G) return;
  $('#pTop').innerHTML = playerBar(flipped ? 'w' : 'b');
  $('#pBot').innerHTML = playerBar(flipped ? 'b' : 'w');
  const fen = curFen();
  const targets = sel ? legalFrom(fen, sel).map(m => m.to) : [];
  let p = null;
  if (mode === 'main') {
    p = R && cur > 0 ? R.plies[cur - 1] : null;
    const last = cur > 0 ? G.moves[cur - 1].uci : null;
    const arrows = [];
    if (p && p.bestSan && !['teoria'].includes(p.tag) && ['imprecisao', 'erro', 'capivarada', 'perdida', 'bom', 'excelente'].includes(p.tag)) arrows.push([p.best, '#7fa650', 15, .85]);
    if (showBestArrow && R) { const nxt = R.plies[cur]; if (nxt && nxt.best) arrows.push([nxt.best, '#3a8ad6', 15, .85]); else if (cur === 0 && R.start.pv[0]) arrows.push([R.start.pv[0], '#3a8ad6', 15, .85]); }
    drawBoard({ fen, last, tag: p ? p.tag : null, arrows, targets, hide: drag ? drag.from : null });
    if (R) { if (p) setEval(p.cp, p.mate); else setEval(R.start.cp, R.start.mate); } else setEval(0, null);
  } else if (mode === 'var') {
    const last = VAR.idx > 0 ? VAR.ucis[VAR.idx - 1] : (VAR.base > 0 ? G.moves[VAR.base - 1].uci : null);
    const arrows = liveLines && liveFen === fen && liveLines[0] ? [[liveLines[0].pv[0], '#3a8ad6', 15, .8]] : [];
    drawBoard({ fen, last, arrows, targets, hide: drag ? drag.from : null });
    if (liveLines && liveFen === fen && liveLines[0]) setEval(liveLines[0].cp, liveLines[0].mate);
  } else if (mode === 'retry') {
    const pl = R.plies[RETRY.ply - 1];
    const last = RETRY.ply > 1 ? G.moves[RETRY.ply - 2].uci : null;
    const arrows = RETRY.reveal ? [[pl.best, '#7fa650', 15, .85]] : (RETRY.wrong ? [[RETRY.wrong, '#fa412d', 13, .7]] : []);
    drawBoard({ fen, last, arrows, targets, hide: drag ? drag.from : null });
  }
  renderBubble(p);
  renderMovesCur();
  drawGraph();
  // botões
  $('#backLine').hidden = mode === 'main';
  const canRetry = mode === 'main' && p && ['imprecisao', 'erro', 'capivarada', 'perdida'].includes(p.tag);
  $('#retry').hidden = !canRetry;
  $('#showBest').hidden = !(mode === 'retry' && !RETRY.solved);
  if ((!$('#tab-engine').hidden && mode !== 'retry') || mode === 'var') startLive(fen);
}

function renderBubble(p) {
  let h = '';
  if (!R && G) { h = `<div class="bh">Analisando a partida…</div><div class="bt">O Stockfish está revisando cada lance. Já dá pra navegar pelos lances enquanto isso.</div>`; }
  else if (mode === 'retry') {
    const pl = R.plies[RETRY.ply - 1]; const side = pl.color === 'w' ? 'as brancas' : 'as pretas';
    if (RETRY.solved) h = `<div class="bh">${icon('melhor')} ${RETRY.msg}</div><div class="bt">Avance com ▶ para continuar a revisão.</div>`;
    else if (RETRY.reveal) h = `<div class="bh">💡 A resposta era <b>${pl.bestSan}</b></div><div class="bt">Linha: ${pvSan(pl.fenBefore, pl.bestPv, 8)}</div>`;
    else h = `<div class="bh">🎯 Tente de novo</div><div class="bt">${RETRY.msg || `Encontre um lance melhor que <b>${pl.san}</b> para ${side}.`}</div>`;
  } else if (mode === 'var') {
    const ln = liveLines && liveFen === VAR.fens[VAR.idx] ? liveLines[0] : null;
    const seq = VAR.sans.map((s, i) => `<span style="${i + 1 === VAR.idx ? 'font-weight:800;text-decoration:underline' : ''}">${s}</span>`).join(' ');
    h = `<div class="bh">🔍 Explorando ${ln ? `<span class="ev ${ln.cp >= 0 ? 'wht' : ''}">${evalTxt(ln.cp, ln.mate)}</span>` : ''}</div><div class="bt">${seq || 'Mova as peças para testar ideias.'}</div>`;
  } else if (!p) {
    const st = R.stats; const h0 = G.headers;
    const res = h0.Result === '1-0' ? `${h0.White} venceu` : h0.Result === '0-1' ? `${h0.Black} venceu` : h0.Result === '1/2-1/2' ? 'Empate' : '';
    const n = nick().toLowerCase(); const myC = (h0.White || '').toLowerCase() === n ? 'w' : (h0.Black || '').toLowerCase() === n ? 'b' : null;
    let extra = '';
    if (myC) { const c = st[myC].counts; const bad = c.capivarada + c.erro; extra = bad ? ` Você cometeu <b>${c.capivarada}</b> capivarada(s) e <b>${c.erro}</b> erro(s)${c.perdida ? ` e deixou passar <b>${c.perdida}</b> chance(s)` : ''}. Bora ver onde foi!` : ' Partida bem limpa, sem erros graves. 👏'; }
    const term = (G.headers.Termination || '').replace(/won on time/, 'venceu no tempo').replace(/won by resignation/, 'venceu por desistência')
      .replace(/won by checkmate/, 'venceu por xeque-mate').replace(/won - game abandoned/, 'venceu por abandono').replace(/Game drawn by repetition/, 'Empate por repetição')
      .replace(/Game drawn by stalemate/, 'Empate por afogamento').replace(/Game drawn by agreement/, 'Empate combinado').replace(/Game drawn by insufficient material/, 'Empate por material insuficiente')
      .replace(/Game drawn by timeout vs insufficient material/, 'Empate (tempo esgotado, mas sem material para mate)').replace(/Game drawn by 50-move rule/, 'Empate pela regra dos 50 lances');
    h = `<div class="bh">${res ? res + '!' : 'Partida analisada!'}</div><div class="bt">${term ? term + '.' : ''}${extra}</div>`;
  } else {
    h = `<div class="bh">${icon(p.tag)} ${TAGS[p.tag].nome} <span class="ev ${p.cp >= 0 ? 'wht' : ''}">${evalTxt(p.cp, p.mate)}</span></div><div class="bt">${p.coach}${p.spent != null ? ` <span style="color:#8b8987">· ${p.spent.toFixed(1)}s</span>` : ''}</div>`;
  }
  $('#bubble').innerHTML = h;
}

/* ======================= gráfico ======================= */
function drawGraph() {
  const g = $('#graph'); const W = g.clientWidth || 380, H = 80; g.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (!R) { g.innerHTML = `<rect width="${W}" height="${H}" fill="#403d39"/><rect width="${W}" height="${H / 2}" y="${H / 2}" fill="#fff"/>`; return; }
  const n = R.plies.length || 1, xs = i => i / n * W;
  const vals = [winp(R.start.cp), ...R.plies.map(p => p.mate != null ? ((p.mate > 0 || (p.mate === 0 && p.cp > 0)) ? 100 : 0) : winp(p.cp))];
  const ys = v => H - v / 100 * H;
  let s = `<rect width="${W}" height="${H}" fill="#403d39"/><path d="M0,${H} ${vals.map((v, i) => `L${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ')} L${W},${H}Z" fill="#fff"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-width="1" opacity=".6"/>`;
  s += `<line x1="${xs(cur)}" x2="${xs(cur)}" y1="0" y2="${H}" stroke="#81b64c" stroke-width="2"/>`;
  R.plies.forEach((p, i) => { if (['brilhante', 'otimo', 'erro', 'capivarada', 'perdida'].includes(p.tag)) s += `<circle cx="${xs(i + 1)}" cy="${ys(vals[i + 1])}" r="${i + 1 === cur ? 6 : 4.2}" fill="${TAGS[p.tag].cor}" stroke="#222" stroke-width="1"/>`; });
  g.innerHTML = s;
}
$('#graph').addEventListener('click', e => { if (!R) return; const r = e.currentTarget.getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * R.plies.length)); });

/* ======================= resumo e lista ======================= */
function renderSummary() {
  const h = G.headers;
  $('#sumW').textContent = h.White || 'Brancas'; $('#sumB').textContent = h.Black || 'Pretas';
  $('#accW').textContent = R.stats.w.acc != null ? R.stats.w.acc.toFixed(1) : '–';
  $('#accB').textContent = R.stats.b.acc != null ? R.stats.b.acc.toFixed(1) : '–';
  $('#counts').innerHTML = ORDEM.map(t => `<div class="nm">${TAGS[t].nome}</div><div style="color:${TAGS[t].cor}">${R.stats.w.counts[t]} ${icon(t, 1)}</div><div style="color:${TAGS[t].cor}">${icon(t, 1)} ${R.stats.b.counts[t]}</div>`).join('');
  const op = R.opening ? R.opening.split('|') : null;
  $('#opening').innerHTML = op ? `Abertura: <b>${op[1]}</b> <span>(${op[0]})</span>` : (h.ECO ? `Abertura: <b>${h.ECO}</b>` : '');
}
function renderMoves() {
  let m = '';
  G.moves.forEach((mv, i) => {
    const p = R ? R.plies[i] : null; const odd = Math.floor(i / 2) % 2 ? 'row-odd' : '';
    if (mv.color === 'w' || i === 0) m += `<div class="n ${odd}">${Math.floor(i / 2) + 1}.</div>` + (mv.color === 'b' ? `<div class="${odd}">…</div>` : '');
    const showI = p && !['bom', 'excelente'].includes(p.tag);
    m += `<div class="m ${odd}" data-i="${i + 1}">${showI ? icon(p.tag, 1) : ''}${mv.san}</div>`;
  });
  $('#moves').innerHTML = m;
}
function renderMovesCur() {
  $$('#moves .m').forEach(e => e.classList.toggle('cur', +e.dataset.i === cur && mode === 'main'));
  const el = $('#moves .m.cur'), box = $('#tab-moves');
  if (el && !box.hidden) { const t = el.offsetTop - box.offsetTop; if (t < box.scrollTop + 10 || t > box.scrollTop + box.clientHeight - 40) box.scrollTop = t - box.clientHeight / 2; }
}
$('#moves').addEventListener('click', e => { const el = e.target.closest('.m'); if (el) go(+el.dataset.i); });
$$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
function setTab(t) { $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $$('.tab').forEach(x => x.hidden = x.id !== 'tab-' + t); if (t === 'engine') startLive(curFen()); renderMovesCur(); }

/* ======================= engine ao vivo ======================= */
function startLive(fen) {
  if (liveFen === fen && liveLines) { renderLines(); return; }
  const token = ++liveToken; liveFen = fen; liveLines = null; renderLines();
  if (new Chess(fen).isGameOver()) return;
  if (!live) live = new Engine();
  const prev = liveBusy;
  live.stop();
  liveBusy = (async () => {
    await prev; if (token !== liveToken) return;
    await live.analyse(fen, { depth: 20, multipv: 3, onInfo: L => { if (token !== liveToken) { live.stop(); return; } if (L[0] && L[0].depth >= 8) { liveLines = L; renderLines(); if (mode === 'var') { render(); } } } });
  })();
}
function renderLines() {
  const fen = liveFen; const L = liveLines;
  if (!L) { $('#lines').innerHTML = `<div class="info">Stockfish pensando…</div>`; return; }
  $('#lines').innerHTML = `<div class="info">Stockfish 19 · profundidade ${L[0].depth} · clique numa linha para jogar</div>` +
    L.filter(Boolean).map(l => `<div class="ln" data-u="${l.pv[0]}"><span class="sc ${l.cp < 0 ? 'neg' : ''}">${evalTxt(l.cp, l.mate)}</span><span>${pvSan(fen, l.pv, 10)}</span></div>`).join('');
}
$('#lines').addEventListener('click', e => { const l = e.target.closest('.ln'); if (l) userMove(l.dataset.u); });

/* ======================= navegação ======================= */
function go(i) { if (!G) return; mode = 'main'; VAR = null; RETRY = null; sel = null; cur = Math.max(0, Math.min(G.moves.length, i)); render(); }
function step(d) {
  if (mode === 'var') { const n = VAR.idx + d; if (n < 0) return; if (n === 0 && d < 0) { VAR.idx = 0; render(); return; } if (n <= VAR.fens.length - 1) { VAR.idx = n; sel = null; render(); } return; }
  if (mode === 'retry') { go(d > 0 ? RETRY.ply : RETRY.ply - 1); return; }
  go(cur + d);
}
$('#bStart').onclick = () => mode === 'var' ? (VAR.idx = 0, render()) : go(0);
$('#bEnd').onclick = () => mode === 'var' ? (VAR.idx = VAR.fens.length - 1, render()) : go(G.moves.length);
$('#bPrev').onclick = () => step(-1); $('#bNext').onclick = () => step(1);
$('#flip').onclick = () => { flipped = !flipped; render(); };
$('#backLine').onclick = () => go(mode === 'retry' ? RETRY.ply - 1 : VAR.base);
$('#startReview').onclick = () => { setTab('moves'); go(1); };
$('#retry').onclick = () => { const p = R.plies[cur - 1]; mode = 'retry'; RETRY = { ply: cur, fen: p.fenBefore, solved: false, msg: '' }; flipped = p.color === 'b'; sel = null; render(); };
$('#showBest').onclick = () => { RETRY.reveal = true; render(); };
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || !G || $('#review').hidden) return;
  const k = e.key;
  if (k === 'ArrowRight') step(1); else if (k === 'ArrowLeft') step(-1); else if (k === 'ArrowUp') $('#bStart').click(); else if (k === 'ArrowDown') $('#bEnd').click();
  else if (k === 'f' || k === 'F') $('#flip').click(); else if (k === 'Escape' && mode !== 'main') $('#backLine').click();
  else return; e.preventDefault();
});

/* ======================= lances do usuário (arrastar / clicar) ======================= */
function svgPoint(e) { const r = $('#board').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 800, (e.clientY - r.top) / r.height * 800]; }
$('#board').addEventListener('pointerdown', e => {
  if (!G) return; const [x, y] = svgPoint(e); const sq = xySq(x, y); if (!sq) return;
  const fen = curFen();
  if (sel && legalFrom(fen, sel).some(m => m.to === sq)) { const from = sel; sel = null; userMove(from + sq); return; }
  const lm = legalFrom(fen, sq);
  if (!lm.length) { sel = null; render(); return; }
  sel = sq; drag = { from: sq, piece: parseFen(fen)[sq], moved: false }; render();
  $('#board').setPointerCapture(e.pointerId); moveDrag(x, y);
});
function moveDrag(x, y) { const L = $('#dragLayer'); if (L && drag) L.innerHTML = `<image x="${x - 55}" y="${y - 55}" width="110" height="110" href="${PIECE_IMG(drag.piece)}" style="pointer-events:none"/>`; }
$('#board').addEventListener('pointermove', e => { if (!drag) return; const [x, y] = svgPoint(e); drag.moved = true; moveDrag(x, y); });
$('#board').addEventListener('pointerup', e => {
  if (!drag) return; const [x, y] = svgPoint(e); const sq = xySq(x, y); const from = drag.from; drag = null;
  if (sq && sq !== from && legalFrom(curFen(), from).some(m => m.to === sq)) { sel = null; userMove(from + sq); return; }
  render();
});

async function userMove(uci) {
  const fen = curFen(); const c = new Chess(fen);
  let m; try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch { return; }
  const u = m.from + m.to + (m.promotion || '');
  if (mode === 'retry') return retryCheck(u, m.san, c.fen());
  if (mode === 'main') {
    if (cur < G.moves.length && G.moves[cur].uci === u) { go(cur + 1); return; }
    mode = 'var'; VAR = { base: cur, fens: [fen], sans: [], ucis: [], idx: 0 };
  }
  if (VAR.idx < VAR.ucis.length && VAR.ucis[VAR.idx] === u) { VAR.idx++; render(); return; }
  VAR.fens = VAR.fens.slice(0, VAR.idx + 1); VAR.sans = VAR.sans.slice(0, VAR.idx); VAR.ucis = VAR.ucis.slice(0, VAR.idx);
  const ply = new Chess(fen); const num = ply.moveNumber();
  VAR.sans.push((m.color === 'w' ? num + '. ' : (VAR.idx === 0 ? num + '... ' : '')) + m.san); VAR.ucis.push(u); VAR.fens.push(c.fen()); VAR.idx++;
  render();
}
async function retryCheck(u, san, fenAfter) {
  const pl = R.plies[RETRY.ply - 1];
  RETRY.wrong = null;
  if (u === pl.best || u === pl.uci && false) { RETRY.solved = true; RETRY.msg = `Isso! <b>${san}</b> é o melhor lance.`; RETRY.fen = fenAfter; render(); return; }
  if (u === pl.uci) { RETRY.msg = `Esse é o lance da partida (${pl.san}). Procure outro!`; render(); return; }
  RETRY.msg = 'Checando…'; RETRY.fen = fenAfter; render();
  if (!live) live = new Engine();
  liveToken++; liveFen = null; live.stop(); await liveBusy;
  const L = await live.analyse(fenAfter, { depth: 12, multipv: 1 });
  const sign = pl.color === 'w' ? 1 : -1; const after = L[0] ? L[0].cp : 0;
  const loss = winp(sign * pl.bestCp) - winp(sign * after);
  if (loss <= 3) { RETRY.solved = true; RETRY.msg = `Boa! <b>${san}</b> também funciona.`; render(); return; }
  RETRY.wrong = u; RETRY.fen = pl.fenBefore; RETRY.msg = `<b>${san}</b> não resolve. Tente de novo!`; render();
}

/* ======================= análise ======================= */
function cacheKey(game, depth) { return `rv2:${game.id || game.fens.join('|').length + ':' + game.moves.map(m => m.uci).join('').slice(0, 200)}:${depth}`; }
function showReview() { $('#home').hidden = true; $('#review').hidden = false; $('#topSearch').hidden = false; sizeBoard(); }
function showHome() { $('#home').hidden = false; $('#review').hidden = true; $('#topSearch').hidden = true; }

async function analyze(game) {
  const token = ++runToken; G = game; R = null; cur = 0; mode = 'main'; VAR = null; RETRY = null; sel = null; liveFen = null;
  const n = nick().toLowerCase(); flipped = (G.headers.Black || '').toLowerCase() === n;
  showReview(); setTab('sum'); renderMoves(); render();
  $('#accW').textContent = '…'; $('#accB').textContent = '…'; $('#counts').innerHTML = ''; $('#opening').textContent = '';
  if (G.link) history.replaceState(null, '', '?link=' + encodeURIComponent(G.link)); else history.replaceState(null, '', location.pathname);
  const depth = +$('#depth').value; const key = cacheKey(G, depth);
  const movetime = { 12: 0, 16: 400, 22: 1200 }[depth] || 0;
  if (!OPENINGS) OPENINGS = await fetch('lib/openings.json').then(r => r.json()).catch(() => ({}));
  let lines = null;
  try { lines = JSON.parse(localStorage.getItem(key) || 'null'); } catch { }
  if (!lines) {
    const t0 = performance.now();
    const todo = G.fens.map((f, i) => i).filter(i => !new Chess(G.fens[i]).isGameOver());
    lines = new Array(G.fens.length).fill(null).map(() => []);
    if (!pool) pool = new EnginePool(EnginePool.size());
    $('#progress').hidden = false; let done = 0;
    const upd = () => { $('#pfill').style.width = (100 * done / todo.length) + '%'; $('#ptext').textContent = `Analisando… ${done}/${todo.length} posições · ${pool.n} motores em paralelo`; };
    upd();
    await pool.analyseAll(todo.map(i => G.fens[i]), { depth, multipv: 2, movetime }, (k, L) => { if (token !== runToken) return; lines[todo[k]] = L.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 12) })); done++; upd(); }, () => token !== runToken);
    if (token !== runToken) return;
    $('#progress').hidden = true;
    window.__lastAnalysisSec = (performance.now() - t0) / 1000; console.log('análise em', window.__lastAnalysisSec.toFixed(1), 's');
    try { localStorage.setItem(key, JSON.stringify(lines)); } catch { pruneCache(); try { localStorage.setItem(key, JSON.stringify(lines)); } catch { } }
  }
  R = classify(G, lines, OPENINGS);
  try { const nAdd = addMistakesFromReview(G, R, nick()); if (nAdd) toast(`🧩 ${nAdd} erro(s) seus viraram problemas em <a href="problemas.html?modo=mine">Problemas → Meus erros</a>.`); } catch (e) { console.warn(e); }
  renderSummary(); renderMoves(); render();
}
function pruneCache() { const ks = Object.keys(localStorage).filter(k => k.startsWith('rv2:')); ks.slice(0, Math.ceil(ks.length / 2)).forEach(k => localStorage.removeItem(k)); }

async function runInput(text) {
  text = (text || '').trim(); if (!text) return toast('Cole o link da partida do chess.com.');
  localStorage.setItem('nick', nick());
  try {
    if (text.includes('[') || /\b1\.\s*[a-hNBRQKO]/.test(text)) return analyze(fromPGN(text));
    if (!parseLink(text)) return toast('Isso não parece um link do chess.com nem um PGN.');
    $('#go').disabled = true; $('#go').textContent = 'Buscando…';
    const g = await fromLink(text, nick(), msg => { $('#go').textContent = '…'; });
    await analyze(g);
  } catch (e) { toast(e.message); console.error(e); if (/nick/i.test(e.message)) { showHome(); const n = $('#nick'); n.focus(); n.style.borderColor = '#fa412d'; setTimeout(() => n.style.borderColor = '', 3000); } }
  finally { $('#go').disabled = false; $('#go').textContent = 'Analisar'; }
}
$('#go').onclick = () => runInput($('#link').value);
$('#link').addEventListener('keydown', e => { if (e.key === 'Enter') runInput($('#link').value); });
$('#topGo').onclick = () => runInput($('#topLink').value);
$('#topLink').addEventListener('keydown', e => { if (e.key === 'Enter') runInput($('#topLink').value); });
$('#pgnToggle').onclick = () => $('#pgnBox').hidden = !$('#pgnBox').hidden;
$('#goPgn').onclick = () => runInput($('#pgn').value);
$('#depth').onchange = () => localStorage.setItem('depth', $('#depth').value);

/* ======================= partidas recentes ======================= */
let RECENT = [];
async function loadRecent() {
  const u = nick(); if (!u) { $('#recentList').innerHTML = '<div class="empty">Digite seu nick acima para ver suas partidas.</div>'; return; } localStorage.setItem('nick', u);
  const myTok = (loadRecent.tok = (loadRecent.tok || 0) + 1);
  $('#recentList').innerHTML = '<div class="empty">Carregando partidas…</div>';
  try {
    const got = (await listGames(u)).slice(0, 40); if (myTok !== loadRecent.tok) return; RECENT = got;
    const tcI = { bullet: '⚡', blitz: '🔥', rapid: '⏱️', daily: '☀️' };
    const DR = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
    $('#recentList').innerHTML = RECENT.length ? RECENT.map((g, i) => {
      const meW = g.white.username.toLowerCase() === u.toLowerCase(); const me = meW ? g.white : g.black, op = meW ? g.black : g.white;
      const res = me.result === 'win' ? ['win', '+'] : DR.includes(me.result) ? ['draw', '='] : ['loss', '−'];
      const acc = g.accuracies ? `${(meW ? g.accuracies.white : g.accuracies.black).toFixed(1)}%` : '';
      const d = new Date(g.end_time * 1000).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      const opn = (g.eco || '').split('/').pop().replace(/-/g, ' ').slice(0, 42);
      return `<div class="g" data-i="${i}"><div class="tc">${tcI[g.time_class] || '♟'}</div><div><div class="who">${meW ? '⚪' : '⚫'} vs ${op.username} <small>(${op.rating})</small></div><div class="meta">${d} · ${opn}</div></div><div class="acc">${acc}</div><div class="res ${res[0]}">${res[1]}</div></div>`;
    }).join('') : '<div class="empty">Nenhuma partida nos últimos 2 meses.</div>';
  } catch (e) { if (myTok !== loadRecent.tok) return; $('#recentList').innerHTML = `<div class="empty">${/não encontrado/.test(e.message) ? `Não achei o usuário <b>${u}</b> no chess.com. Confere se o nick está certo.` : e.message}</div>`; }
}
$('#loadRecent').onclick = loadRecent;
// o nick é salvo e as partidas aparecem enquanto você digita (sem precisar sair do campo)
let nickT = null;
$('#nick').addEventListener('input', () => { localStorage.setItem('nick', nick()); clearTimeout(nickT); if (nick().length >= 3) nickT = setTimeout(loadRecent, 700); });
$('#nick').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(nickT); loadRecent(); } });
$('#recentList').addEventListener('click', e => { const el = e.target.closest('.g'); if (el) analyze(fromPub(RECENT[+el.dataset.i])); });

/* ======================= início ======================= */
(async function init() {
  sizeBoard();
  $('#nick').value = localStorage.getItem('nick') || '';
  if (['12', '16', '22'].includes(localStorage.getItem('depth'))) $('#depth').value = localStorage.getItem('depth');
  $('#shortcutEx').textContent = location.host + '/game/live/123456789';
  const q = new URLSearchParams(location.search);
  const fromPath = /^\/(game|analysis)\//.test(location.pathname) ? 'https://www.chess.com' + location.pathname : null;
  const link = q.get('link') || fromPath;
  if (q.get('pgn') === 'jogo') { const pg = localStorage.getItem('ac_pendingPgn'); if (pg) { history.replaceState(null, '', location.pathname); runInput(pg); } }
  if (link) { $('#link').value = link; $('#topLink').value = link; runInput(link); }
  if (nick()) loadRecent();
  setTimeout(() => { if (!pool) pool = new EnginePool(EnginePool.size()); }, 300);  // pré-carrega os motores
  addEventListener('popstate', () => location.reload());
})();
