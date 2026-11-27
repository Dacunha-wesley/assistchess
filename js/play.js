import { Chess } from '../lib/chess.js';
import { Board, sizeBoardVar, START, sound } from './board.js';
import { Engine } from './engine.js';
import { winp, evalTxt } from './analysis.js';

const $ = s => document.querySelector(s);
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const wait = ms => new Promise(r => setTimeout(r, ms));

const BOTS = [
  { id: 'capi', nome: 'Capivara', em: '🦫', elo: 250, T: 400, blunder: .35, depth: 3, fala: 'Oi! Eu ainda tô aprendendo como o cavalo anda…' },
  { id: 'peao', nome: 'Peãozinho', em: '♟️', elo: 500, T: 230, blunder: .16, depth: 5, fala: 'Bora! Prometo não deixar a dama pendurada… muito.' },
  { id: 'cavalo', nome: 'Cavaleiro', em: '🐴', elo: 800, T: 120, blunder: .07, depth: 7, fala: 'Cuidado com meus garfos!' },
  { id: 'bispo', nome: 'Bispo', em: '⛪', elo: 1100, T: 55, blunder: .025, depth: 9, fala: 'Jogo sólido e diagonais longas.' },
  { id: 'torre', nome: 'Torre', em: '🏰', elo: 1400, uci: 1400, fala: 'Agora começa o xadrez de verdade.' },
  { id: 'dama', nome: 'Dama', em: '👑', elo: 1800, uci: 1800, fala: 'Vou te mostrar como se ataca.' },
  { id: 'gm', nome: 'Grande Mestre', em: '🎓', elo: 2400, uci: 2400, fala: 'Boa sorte. Vai precisar.' },
  { id: 'sf', nome: 'Stockfish', em: '🤖', elo: 3200, max: true, fala: 'Nível máximo. Sem piedade.' },
];

let S = LS.get('ac_play', null);   // {bot, color, moves:[uci], over, result, why, showEval, hints}
let botEng = null, helpEng = null, thinking = false, hintArrow = null, evalNow = null, token = 0;
let setup = { bot: LS.get('ac_playbot', 'peao'), color: LS.get('ac_playcolor', 'w'), showEval: LS.get('ac_playeval', false) };

sizeBoardVar(560, 200); addEventListener('resize', () => sizeBoardVar(560, 200));
const board = new Board($('#board'), { onMove: u => userMove(u), canMove: () => S && !S.over && !thinking && game().turn() === S.color });
const bot = () => BOTS.find(b => b.id === (S ? S.bot : setup.bot));
const getBotEng = () => botEng || (botEng = new Engine());
const getHelp = () => helpEng || (helpEng = new Engine());

function game() { const c = new Chess(); for (const u of S.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; }
function save() { LS.set('ac_play', S); }

/* ---------------- render ---------------- */
function bar(isBot) {
  const b = bot(); const nick = localStorage.getItem('nick') || 'Você';
  const c = isBot ? (S.color === 'w' ? 'b' : 'w') : S.color;
  if (isBot) return `<div class="av ${c}" style="font-size:24px">${b.em}</div><div><div class="nm">${b.nome}<span class="rt">(${b.elo})</span></div><div class="cap">${thinking ? 'pensando…' : ''}</div></div>`;
  return `<div class="av ${c}">${nick[0].toUpperCase()}</div><div><div class="nm">${nick}</div><div class="cap"></div></div>`;
}
function render() {
  if (!S) return renderSetup();
  const c = game(); const hist = c.history({ verbose: true });
  const last = hist.length ? hist[hist.length - 1] : null;
  board.set({ fen: c.fen(), last: last ? last.from + last.to : null, flipped: board._userFlip ?? (S.color === 'b'), arrows: hintArrow ? [[hintArrow, '#3a8ad6', 15, .85]] : [], marks: [] });
  const topIsBot = board.flipped === (S.color === 'b');
  $('#pTop').innerHTML = bar(topIsBot);
  $('#pBot').innerHTML = bar(!topIsBot);
  $('#evalbar').style.visibility = S.showEval ? 'visible' : 'hidden';
  let mv = ''; hist.forEach((m, i) => { if (i % 2 === 0) mv += `<div class="n">${i / 2 + 1}.</div>`; mv += `<div class="m">${m.san}</div>`; });
  const b = bot();
  $('#body').innerHTML = `
    <div class="coach" style="padding:0"><div class="avatar">${b.em}</div><div class="bubble" id="bubble">${S.over ? endText() : (thinking ? `${b.nome} está pensando…` : (hist.length < 2 ? b.fala : (c.turn() === S.color ? 'Sua vez!' : '…')))}</div></div>
    <div class="moves" style="max-height:260px;overflow:auto" id="mlist">${mv || '<div class="muted" style="grid-column:1/4">Nenhum lance ainda.</div>'}</div>
    ${S.over ? `<button class="btn green big full" id="review">🔍 Revisar partida</button><div class="btnrow"><button class="btn ghost" id="again">↻ Jogar de novo</button><button class="btn ghost" id="newg">Trocar adversário</button></div>`
      : `<div class="btnrow"><button class="btn ghost" id="hint">💡 Dica</button><button class="btn ghost" id="undo">↶ Voltar</button><button class="btn ghost" id="resign">🏳 Desistir</button></div>
         <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="evt" ${S.showEval ? 'checked' : ''}> mostrar barra de avaliação</label>`}`;
  const ml = $('#mlist'); ml.scrollTop = ml.scrollHeight;
  if ($('#hint')) { $('#hint').onclick = hint; $('#undo').onclick = undo; $('#resign').onclick = () => { if (confirm('Desistir da partida?')) finish(S.color === 'w' ? '0-1' : '1-0', 'desistência'); }; $('#evt').onchange = e => { S.showEval = e.target.checked; LS.set('ac_playeval', S.showEval); save(); render(); updEval(); }; }
  if ($('#review')) { $('#review').onclick = review; $('#again').onclick = () => newGame(S.bot, S.colorChoice || S.color); $('#newg').onclick = () => { S = null; LS.set('ac_play', null); board._userFlip = undefined; render(); }; }
  if (S.showEval && evalNow) setEval(evalNow.cp, evalNow.mate);
}
function endText() { const won = (S.result === '1-0' && S.color === 'w') || (S.result === '0-1' && S.color === 'b'); const draw = S.result === '1/2-1/2';
  return `<b>${draw ? 'Empate' : won ? 'Você venceu! 🎉' : `${bot().nome} venceu`}</b> — ${S.why}. Revise a partida para ver onde dava pra melhorar.`; }
function setEval(cp, mate) {
  const pct = mate != null ? (mate > 0 ? 100 : 0) : Math.max(2, Math.min(98, winp(cp)));
  $('#evalbar').classList.toggle('flip', board.flipped); $('#evalfill').style.height = pct + '%';
  const t = $('#evaltxt'); t.textContent = evalTxt(cp, mate).replace('+', ''); const wa = cp >= 0, bottom = wa !== board.flipped;
  t.style.top = bottom ? '' : '6px'; t.style.bottom = bottom ? '6px' : ''; t.style.color = wa ? '#312e2b' : '#fff';
}
async function updEval() {
  if (!S || !S.showEval) return; const fen = game().fen(); const t = ++token;
  const e = getHelp(); e.stop(); const L = await e.analyse(fen, { depth: 12, multipv: 1 }); if (t !== token) return;
  if (L[0]) { evalNow = L[0]; setEval(L[0].cp, L[0].mate); }
}

function renderSetup() {
  board.set({ fen: START, last: null, arrows: [], marks: [], flipped: setup.color === 'b' });
  $('#pTop').innerHTML = ''; $('#pBot').innerHTML = ''; $('#evalbar').style.visibility = 'hidden';
  const b = BOTS.find(x => x.id === setup.bot);
  $('#body').innerHTML = `
    <div class="coach" style="padding:0"><div class="avatar">${b.em}</div><div class="bubble">${b.fala}</div></div>
    <div class="bots">${BOTS.map(x => `<div class="bot ${x.id === setup.bot ? 'on' : ''}" data-id="${x.id}"><div class="em">${x.em}</div><div class="bn">${x.nome}</div><div class="be">${x.elo}</div></div>`).join('')}</div>
    <div class="muted">Jogar de:</div>
    <div class="seg" id="col">${[['w', '⚪ Brancas'], ['r', '🎲 Sorteio'], ['b', '⚫ Pretas']].map(([k, n]) => `<button data-c="${k}" class="${k === setup.color ? 'on' : ''}">${n}</button>`).join('')}</div>
    <button class="btn green big full" id="play">Jogar</button>
    <div class="muted">Sem relógio — é treino. Você pode pedir dica e voltar lances. No fim, clique em <b>Revisar</b> para ver seus erros.</div>`;
  document.querySelectorAll('.bot').forEach(el => el.onclick = () => { setup.bot = el.dataset.id; LS.set('ac_playbot', setup.bot); renderSetup(); });
  document.querySelectorAll('#col button').forEach(el => el.onclick = () => { setup.color = el.dataset.c; LS.set('ac_playcolor', setup.color); renderSetup(); });
  $('#play').onclick = () => newGame(setup.bot, setup.color);
}

/* ---------------- jogo ---------------- */
function newGame(botId, colorChoice) {
  const color = colorChoice === 'r' ? (Math.random() < .5 ? 'w' : 'b') : colorChoice;
  S = { bot: botId, color, colorChoice, moves: [], over: false, result: null, why: '', showEval: setup.showEval, started: new Date().toISOString() };
  board._userFlip = undefined; hintArrow = null; evalNow = null; save(); $('#ov').hidden = true; render(); updEval();
  if (color === 'b') botMove();
}
function checkEnd() {
  const c = game();
  if (c.isCheckmate()) return finish(c.turn() === 'w' ? '0-1' : '1-0', 'xeque-mate');
  if (c.isStalemate()) return finish('1/2-1/2', 'afogamento');
  if (c.isThreefoldRepetition()) return finish('1/2-1/2', 'repetição');
  if (c.isInsufficientMaterial()) return finish('1/2-1/2', 'material insuficiente');
  if (c.isDrawByFiftyMoves()) return finish('1/2-1/2', 'regra dos 50 lances');
  return false;
}
function finish(result, why) {
  S.over = true; S.result = result; S.why = why; save(); sound('end'); thinking = false; token++;
  const won = (result === '1-0' && S.color === 'w') || (result === '0-1' && S.color === 'b');
  $('#ovCard').innerHTML = `<div style="font-size:42px">${result === '1/2-1/2' ? '🤝' : won ? '🏆' : bot().em}</div><div style="font-size:26px;font-weight:900">${result === '1/2-1/2' ? 'Empate' : won ? 'Você venceu!' : 'Você perdeu'}</div><div style="color:#ccc">por ${why}</div><button class="btn green big" id="ovReview">🔍 Revisar partida</button><button class="btn ghost" id="ovClose">Ver tabuleiro</button>`;
  $('#ov').hidden = false; $('#ovReview').onclick = review; $('#ovClose').onclick = () => $('#ov').hidden = true;
  if (won) { const w = LS.get('ac_botwins', {}); w[S.bot] = (w[S.bot] || 0) + 1; LS.set('ac_botwins', w); }
  render(); return true;
}
function userMove(u) {
  if (!S || S.over || thinking) return; const c = game(); if (c.turn() !== S.color) return;
  let m; try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }); } catch { return; }
  S.moves.push(m.from + m.to + (m.promotion || '')); hintArrow = null; save(); sound(m.captured ? 'capture' : 'move');
  render(); if (checkEnd()) return; updEval(); botMove();
}
async function botMove() {
  const b = bot(); thinking = true; render(); const t0 = performance.now(); const tk = ++token;
  const c = game(); const fen = c.fen(); const e = getBotEng();
  let uci = null;
  try {
    if (b.max || b.uci) {
      await e.setOption('UCI_LimitStrength', b.max ? 'false' : 'true');
      if (b.uci) await e.setOption('UCI_Elo', b.uci);
      const L = await e.analyse(fen, { depth: b.max ? 30 : 20, multipv: 1, movetime: b.max ? 1500 : 600 });
      uci = L.bestmove || (L[0] && L[0].pv[0]);
    } else {
      await e.setOption('UCI_LimitStrength', 'false');
      const L = await e.analyse(fen, { depth: b.depth, multipv: 5 });
      const legal = c.moves({ verbose: true });
      if (Math.random() < b.blunder || !L.length) uci = (x => x.from + x.to + (x.promotion || ''))(legal[Math.floor(Math.random() * legal.length)]);
      else {
        const sgn = c.turn() === 'w' ? 1 : -1; const best = Math.max(...L.map(l => sgn * l.cp));
        const ws = L.map(l => Math.exp(-(best - sgn * l.cp) / b.T)); const tot = ws.reduce((a, x) => a + x, 0);
        let r = Math.random() * tot; for (let i = 0; i < L.length; i++) { r -= ws[i]; if (r <= 0) { uci = L[i].pv[0]; break; } } uci = uci || L[0].pv[0];
      }
    }
  } catch (err) { console.error(err); }
  if (tk !== token || !S || S.over) return;
  const el = performance.now() - t0; if (el < 450) await wait(450 - el + Math.random() * 300);
  if (tk !== token) return;
  const c2 = game(); let m; try { m = c2.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch { const l = c2.moves({ verbose: true })[0]; m = c2.move(l); }
  S.moves.push(m.from + m.to + (m.promotion || '')); thinking = false; save(); sound(m.captured ? 'capture' : 'move');
  render(); if (!checkEnd()) updEval();
}
async function hint() {
  if (!S || S.over || thinking) return; const fen = game().fen();
  $('#bubble').textContent = 'Pensando numa dica…';
  const e = getHelp(); token++; e.stop(); const L = await e.analyse(fen, { depth: 14, multipv: 1 });
  if (L[0]) { hintArrow = L[0].pv[0]; S.hints = (S.hints || 0) + 1; save(); render(); $('#bubble').innerHTML = 'A seta azul mostra o melhor lance aqui. 💡'; }
}
function undo() {
  if (!S || S.over || !S.moves.length) return; token++; thinking = false;
  S.moves.pop(); if (S.moves.length && game().turn() !== S.color) S.moves.pop();
  hintArrow = null; save(); render(); updEval();
  if (game().turn() !== S.color) botMove();
}
function review() {
  const c = game(); const b = bot(); const nick = localStorage.getItem('nick') || 'Você';
  const d = new Date(S.started || Date.now());
  c.setHeader('Event', 'AssistChess vs computador'); c.setHeader('Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`);
  c.setHeader('White', S.color === 'w' ? nick : `${b.nome} (bot)`); c.setHeader('Black', S.color === 'b' ? nick : `${b.nome} (bot)`);
  c.setHeader(S.color === 'w' ? 'BlackElo' : 'WhiteElo', String(b.elo)); c.setHeader('Result', S.result || '*'); c.setHeader('Termination', S.why || '');
  localStorage.setItem('ac_pendingPgn', c.pgn());
  location.href = 'index.html?pgn=jogo';
}
$('#flip').onclick = () => { board._userFlip = !board.flipped; render(); };

render();
if (S && !S.over && game().turn() !== S.color) botMove();
updEval();
window.__ac = { board, get S() { return S; }, userMove };
