import { Board, sizeBoardVar, sound } from './board.js';

const $ = s => document.querySelector(s);
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const SQS = [...'abcdefgh'].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r));
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1', START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let opt = LS.get('ac_vis', { mode: 'find', color: 'w', pieces: false, coords: false });
let R = null, tH = null;

sizeBoardVar(); addEventListener('resize', () => sizeBoardVar());
const board = new Board($('#board'));
board.onSquareClick = sq => click(sq);
const rnd = () => SQS[Math.floor(Math.random() * 64)];
const key = () => `ac_visbest_${opt.mode}_${opt.color}`;


function start() {
  const color = opt.color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : opt.color;
  R = { left: 30, score: 0, miss: 0, target: rnd(), color, log: [] };
  board.set({ fen: opt.pieces ? START : EMPTY, coords: opt.coords, flipped: color === 'b', hl: [], marks: [], last: null });
  clearInterval(tH); tH = setInterval(() => { R.left--; if (R.left <= 0) end(); else { const t = $('.timer'); if (t) { t.textContent = '0:' + String(R.left).padStart(2, '0'); t.style.color = R.left <= 5 ? '#ff7769' : ''; } } }, 1000);
  show(); renderRun();
}
function show() {
  if (opt.mode === 'find') { $('#big').textContent = R.target; board.set({ hl: [] }); }
  else { const o = new Set([R.target]); while (o.size < 4) o.add(rnd()); R.opts = [...o].sort(() => Math.random() - .5); $('#big').textContent = ''; board.set({ hl: [[R.target, '#3a8ad6', .8]] }); renderRun(); }
}
function click(sq) { if (!R || opt.mode !== 'find') return; answer(sq); }
function answer(sq) {
  const ok = sq === R.target; R.log.push({ t: R.target, ok });
  if (ok) { R.score++; sound('move'); } else { R.miss++; sound('bad'); board.set({ hl: [[sq, '#fa412d', .7], [R.target, '#81b64c', .7]] }); }
  const prev = R.target; do { R.target = rnd(); } while (R.target === prev);
  if (ok) show(); else setTimeout(() => R && show(), 350);
  renderRun();
}
function end() {
  clearInterval(tH); const best = LS.get(key(), 0); const rec = R.score > best; if (rec) LS.set(key(), R.score);
  $('#big').textContent = '';
  const r = R; R = null;
  $('#body').innerHTML = `<div class="bigstat">${r.score} <small>acertos em 30 s</small></div>
    <div style="text-align:center">${rec ? '🏆 <b>Novo recorde!</b>' : `Recorde: <b>${Math.max(best, r.score)}</b>`} · erros: ${r.miss}</div>
    ${r.log.filter(x => !x.ok).length ? `<div class="muted">Errou: ${r.log.filter(x => !x.ok).map(x => x.t).join(', ')}</div>` : ''}
    <button class="btn green big full" id="go">Jogar de novo</button><button class="btn ghost full" id="back">Opções</button>`;
  $('#go').onclick = start; $('#back').onclick = renderSetup;
  board.set({ coords: true, hl: [] });
}
function renderRun() {
  if (!R) return;
  let h = `<div class="timer" style="${R.left <= 5 ? 'color:#ff7769' : ''}">0:${String(R.left).padStart(2, '0')}</div><div class="bigstat">${R.score} <small>acertos</small></div>
    <div class="banner turn"><span class="kd ${R.color}"></span> Jogando de ${R.color === 'w' ? 'brancas' : 'pretas'}</div>`;
  if (opt.mode === 'find') h += `<div class="muted" style="text-align:center">Clique na casa <b style="font-size:20px;color:#fff">${R.target}</b></div>`;
  else { h += `<div class="muted">Qual é a casa destacada?</div><div class="btnrow">${(R.opts || []).map(s => `<button class="btn ghost" data-s="${s}" style="font-size:22px">${s}</button>`).join('')}</div>`; }
  h += `<button class="btn ghost full" id="stop">Parar</button>`;
  $('#body').innerHTML = h;
  document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => answer(b.dataset.s));
  $('#stop').onclick = () => { R.left = 0; end(); };
}
function renderSetup() {
  R = null; clearInterval(tH); $('#big').textContent = '';
  board.set({ fen: opt.pieces ? START : EMPTY, coords: true, flipped: opt.color === 'b', hl: [], marks: [] });
  const seg = (id, arr, val) => `<div class="seg" id="${id}">${arr.map(([k, n]) => `<button data-v="${k}" class="${k === val ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  $('#body').innerHTML = `<div class="muted">30 segundos para acertar o máximo de casas. Treina a "visão" do tabuleiro — essencial pra calcular lances e ler a revisão.</div>
    ${seg('m', [['find', '🎯 Achar a casa'], ['name', '🔤 Nomear a casa']], opt.mode)}
    ${seg('c', [['w', '⚪ Brancas'], ['r', '🎲 Ambos'], ['b', '⚫ Pretas']], opt.color)}
    <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pc" ${opt.pieces ? 'checked' : ''}> mostrar peças</label>
    <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="co" ${opt.coords ? 'checked' : ''}> mostrar coordenadas durante o jogo (mais fácil)</label>
    <div class="bigstat">🏆 ${LS.get(key(), 0)} <small>recorde neste modo</small></div>
    <button class="btn green big full" id="go">Começar</button>`;
  const bind = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { opt[f] = b.dataset.v; LS.set('ac_vis', opt); renderSetup(); });
  bind('m', 'mode'); bind('c', 'color');
  $('#pc').onchange = e => { opt.pieces = e.target.checked; LS.set('ac_vis', opt); renderSetup(); };
  $('#co').onchange = e => { opt.coords = e.target.checked; LS.set('ac_vis', opt); };
  $('#go').onclick = start;
}
renderSetup();
