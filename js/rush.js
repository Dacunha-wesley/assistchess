import { Board, sizeBoardVar, START } from './board.js';
import { PuzzleRunner } from './puzzlecore.js';

const $ = s => document.querySelector(s);
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const MODES = { m3: { nome: '3 minutos', sec: 180 }, m5: { nome: '5 minutos', sec: 300 }, surv: { nome: 'Sobrevivência', sec: 0 } };

let PZ = [], mode = LS.get('ac_rushmode', 'm3');
let run = null, timerH = null;

sizeBoardVar(); addEventListener('resize', () => sizeBoardVar());
const board = new Board($('#board'), { onMove: u => runner.userMove(u) });
const runner = new PuzzleRunner(board, {
  stopOnWrong: true,
  onTurn: c => { if (run) { run.turn = c; renderRun(); } },
  onWrong: () => { if (!run) return; run.results.push({ ok: false, p: run.cur }); run.strikes++; renderRun(); if (run.strikes >= 3) setTimeout(() => end('3 erros'), 700); else setTimeout(nextPuzzle, 800); },
  onSolved: clean => { if (!run) return; run.results.push({ ok: true, p: run.cur }); run.score++; renderRun(); setTimeout(nextPuzzle, 350); },
});

function pick(k) {
  const target = 400 + k * 55 + (k > 20 ? (k - 20) * 30 : 0);
  const c = PZ.filter(p => Math.abs(p[3] - target) <= 60 && !run.used.has(p[0]));
  const p = c.length ? c[Math.floor(Math.random() * c.length)] : PZ[Math.floor(Math.random() * PZ.length)];
  run.used.add(p[0]); return { id: p[0], fen: p[1], moves: p[2].split(' '), pre: true, rating: p[3] };
}
function nextPuzzle() { if (!run || run.over) return; run.cur = pick(run.results.length); runner.load(run.cur, { delay: 250 }); renderRun(); }

function start() {
  run = { score: 0, strikes: 0, results: [], used: new Set(), left: MODES[mode].sec, over: false, turn: 'w' };
  $('#ov').hidden = true;
  clearInterval(timerH);
  if (run.left) timerH = setInterval(() => { run.left--; renderTimer(); if (run.left <= 0) end('tempo esgotado'); }, 1000);
  nextPuzzle();
}
function end(why) {
  if (!run || run.over) return; run.over = true; clearInterval(timerH); runner.state = 'done'; runner.token++;
  const key = 'ac_rushbest_' + mode; const best = LS.get(key, 0); const rec = run.score > best; if (rec) LS.set(key, run.score);
  const hist = LS.get('ac_rushhist', []); hist.push({ m: mode, s: run.score, d: Date.now() }); LS.set('ac_rushhist', hist.slice(-50));
  $('#ovCard').innerHTML = `<div style="font-size:18px;color:#ccc">Fim — ${why}</div><div style="font-size:64px;font-weight:900">${run.score}</div>
    <div>${rec ? '🏆 <b>Novo recorde!</b>' : `Recorde: <b>${Math.max(best, run.score)}</b>`}</div>
    <button class="btn green big" id="again">Jogar de novo</button>`;
  $('#ov').hidden = false; $('#again').onclick = start;
  renderRun(true);
}
function renderTimer() { const t = $('#timer'); if (!t || !run) return; if (!MODES[mode].sec) { t.textContent = '∞'; return; } const m = Math.floor(run.left / 60), s = run.left % 60; t.textContent = `${m}:${String(s).padStart(2, '0')}`; t.style.color = run.left <= 15 ? '#ff7769' : ''; }

function renderStart() {
  const hist = LS.get('ac_rushhist', []).filter(h => h.m === mode).slice(-8).reverse();
  $('#body').innerHTML = `
    <div class="muted">Resolva o máximo de problemas que conseguir. Eles ficam mais difíceis a cada acerto. <b>3 erros e acabou.</b></div>
    <div class="seg" id="rm">${Object.entries(MODES).map(([k, v]) => `<button data-k="${k}" class="${k === mode ? 'on' : ''}">${v.nome}</button>`).join('')}</div>
    <div class="bigstat">🏆 ${LS.get('ac_rushbest_' + mode, 0)} <small>seu recorde</small></div>
    <button class="btn green big full" id="go">Começar</button>
    ${hist.length ? `<div class="muted">Últimas: ${hist.map(h => `<b>${h.s}</b>`).join(' · ')}</div>` : ''}`;
  document.querySelectorAll('#rm button').forEach(b => b.onclick = () => { mode = b.dataset.k; LS.set('ac_rushmode', mode); renderStart(); });
  $('#go').onclick = start;
}
function renderRun(final) {
  if (!run) return;
  const missed = run.results.filter(r => !r.ok);
  $('#body').innerHTML = `
    <div class="timer" id="timer"></div>
    <div class="bigstat">${run.score} <small>acertos</small></div>
    <div class="strikes">${[0, 1, 2].map(i => `<span class="${i < run.strikes ? 'x' : ''}">❌</span>`).join('')}</div>
    ${!final ? `<div class="banner turn"><span class="kd ${run.turn}"></span> ${run.turn === 'w' ? 'Brancas' : 'Pretas'} jogam</div>` : ''}
    <div class="hist">${run.results.map(r => `<span class="${r.ok ? 'ok' : 'bad'}" title="${r.p.rating}">${r.ok ? '✓' : '✕'}</span>`).join('')}</div>
    ${final && missed.length ? `<div class="muted">Problemas que você errou (clique para ver a solução):</div><div class="chips">${missed.map((r, i) => `<span class="chip" data-i="${i}">#${r.p.id} · ${r.p.rating}</span>`).join('')}</div>` : ''}
    ${final ? `<button class="btn ghost full" id="back">Voltar ao início</button>` : `<button class="btn ghost full" id="quit">Encerrar</button>`}`;
  renderTimer();
  if ($('#quit')) $('#quit').onclick = () => end('encerrado');
  if ($('#back')) $('#back').onclick = () => { run = null; $('#ov').hidden = true; board.set({ fen: START, last: null, marks: [], arrows: [] }); renderStart(); };
  document.querySelectorAll('.chip[data-i]').forEach(c => c.onclick = async () => { $('#ov').hidden = true; const p = missed[+c.dataset.i].p; await runner.load(p, { delay: 200 }); runner.showSolution(); });
}

(async () => {
  renderStart();
  PZ = await fetch('lib/puzzles.json').then(r => r.json());
})();
window.__ac = { runner, get run() { return run; } };
