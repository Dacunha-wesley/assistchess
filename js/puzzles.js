import { Board, sizeBoardVar, applyUci } from './board.js';
import { PuzzleRunner } from './puzzlecore.js';
import { THEME_FILTERS, themeName, loadMistakes, saveMistakes, addMistakesFromReview } from './themes.js';
import { Engine, EnginePool } from './engine.js';
import { winp, evalTxt, pvSan, classify } from './analysis.js';
import { listGames, fromPub } from './games.js';

const $ = s => document.querySelector(s);
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
function toast(m) { const t = $('#toast'); t.innerHTML = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 5000); }

let PZ = [];
let mode = new URLSearchParams(location.search).get('modo') || 'rated';
let theme = LS.get('ac_ptheme', 'mateIn2'), diff = LS.get('ac_pdiff', 0);
let cur = null, lastDelta = null, engine = null, engTok = 0;

sizeBoardVar(); addEventListener('resize', () => sizeBoardVar());
const board = new Board($('#board'), { onMove: u => runner.userMove(u) });
const runner = new PuzzleRunner(board, {
  onTurn: c => banner('turn', `<span class="kd ${c}"></span> ${c === 'w' ? 'Brancas' : 'Pretas'} jogam — encontre o melhor lance`),
  onCorrect: () => banner('ok', '✓ Isso! Continue…'),
  onWrong: (u, first) => { if (first) rate(false); banner('bad', '✕ Não é esse. Tente de novo!'); $('#retryBtn').hidden = true; },
  onSolved: (clean, viaSolution) => {
    if (clean) rate(true);
    banner(viaSolution ? 'info' : 'ok', viaSolution ? '👁 Solução mostrada' : (clean ? '🎉 Resolvido!' : '✓ Resolvido (com ajuda)'));
    afterDone();
  },
  checkAlt: async (fen, uci, pz) => {
    if (pz.bestCp == null) return false;
    banner('turn', 'Checando com o Stockfish…');
    const e = getEngine(); engTok++; e.stop();
    const after = applyUci(fen, uci).fen;
    const L = await e.analyse(after, { depth: 13, multipv: 1 });
    const sign = pz.color === 'w' ? 1 : -1;
    return winp(sign * pz.bestCp) - winp(sign * (L[0] ? L[0].cp : 0)) <= 3;
  },
});
const getEngine = () => engine || (engine = new Engine());

function banner(kind, html) { const b = $('#banner'); b.className = 'banner ' + kind; b.innerHTML = html; }

/* ---------------- rating ---------------- */
function rate(ok) {
  if (!cur || cur.rated === false || cur.counted) return;
  cur.counted = true;
  const r = LS.get('ac_prating', 800), n = LS.get('ac_pcount', 0);
  const E = 1 / (1 + Math.pow(10, (cur.rating - r) / 400));
  const K = n < 20 ? 48 : n < 60 ? 32 : 20;
  let d = Math.round(K * ((ok ? 1 : 0) - E)); if (ok && d < 1) d = 1; if (!ok && d > -1) d = -1;
  LS.set('ac_prating', Math.max(100, r + d)); LS.set('ac_pcount', n + 1);
  const h = LS.get('ac_phist', []); h.push({ ok, d }); LS.set('ac_phist', h.slice(-30));
  LS.set('ac_pstreak', ok ? LS.get('ac_pstreak', 0) + 1 : 0);
  lastDelta = d; renderMode();
}

/* ---------------- escolha do problema ---------------- */
function pickFrom(list, target, spread = 100) {
  const seen = new Set(LS.get('ac_pseen', []));
  for (let w = spread; w <= 2000; w += 100) {
    const c = list.filter(p => Math.abs(p[3] - target) <= w && !seen.has(p[0]));
    if (c.length >= 3 || w >= 2000) { if (!c.length) { LS.set('ac_pseen', []); return list[Math.floor(Math.random() * list.length)]; } return c[Math.floor(Math.random() * c.length)]; }
  }
}
function markSeen(id) { const s = LS.get('ac_pseen', []); s.push(id); LS.set('ac_pseen', s.slice(-4000)); }

async function next() {
  $('#extra').innerHTML = ''; $('#lines').innerHTML = ''; $('#retryBtn').hidden = true; lastDelta = null; engTok++;
  $('#hint').disabled = false; $('#solution').disabled = false;
  if (mode === 'mine') {
    const L = loadMistakes(); if (!L.length) { renderMode(); banner('info', 'Ainda não tem erros salvos. Clique em <b>Gerar</b> acima.'); board.set({ fen: '8/8/8/8/8/8/8/8 w - - 0 1', last: null, marks: [] }); return; }
    const done = new Set(LS.get('ac_mine_done', []));
    let pool = L.filter(x => !done.has(x.id)); if (!pool.length) { LS.set('ac_mine_done', []); pool = L; }
    const m = pool[Math.floor(Math.random() * pool.length)];
    cur = { id: m.id, fen: m.fen, moves: [m.best], pre: false, rated: false, rating: null, themes: '', mine: m, bestCp: m.bestCp, color: m.color };
  } else {
    let list = PZ, target = LS.get('ac_prating', 800);
    if (mode === 'theme') { list = PZ.filter(p => p[4].split(' ').includes(theme)); target += diff; }
    const p = pickFrom(list, target, mode === 'theme' ? 250 : 100);
    cur = { id: p[0], fen: p[1], moves: p[2].split(' '), pre: true, rating: p[3], themes: p[4], rated: mode === 'rated' };
  }
  renderMode();
  await runner.load(cur);
}

function afterDone() {
  if (!cur) return;
  if (cur.mine) { const d = LS.get('ac_mine_done', []); d.push(cur.id); LS.set('ac_mine_done', d); } else markSeen(cur.id);
  $('#hint').disabled = true; $('#solution').disabled = true; $('#retryBtn').hidden = false;
  let h = '';
  if (cur.mine) {
    const m = cur.mine;
    h = `<div class="muted">Da sua partida contra <b>${m.vs}</b> (${(m.date || '').replaceAll('.', '/')}), lance ${m.move}: você jogou <b>${m.played}</b> e perdeu ${m.loss}% de chance de vitória. O certo era <b>${m.bestSan}</b>.${m.link ? ` <a href="index.html?link=${encodeURIComponent(m.link)}">Rever a partida</a>` : ''}</div>`;
  } else {
    h = `<div class="muted">Problema nº ${cur.id} · dificuldade <b>${cur.rating}</b></div><div class="chips">${cur.themes.split(' ').filter(t => !['short', 'long', 'veryLong', 'oneMove', 'crushing', 'advantage', 'equality', 'master', 'masterVsMaster', 'superGM'].includes(t)).map(t => `<span class="chip">${themeName(t)}</span>`).join('')}</div>`;
  }
  h += `<button class="btn ghost sm" id="analyse">🔬 Analisar posição com Stockfish</button>`;
  $('#extra').innerHTML = h;
  $('#analyse').onclick = () => { runner.free(); runLines(runner.fen); banner('info', '🔬 Modo livre: mova as peças à vontade.'); };
}
function runLines(fen) {
  const t = ++engTok; const e = getEngine(); e.stop();
  $('#lines').innerHTML = '<div class="info">Stockfish pensando…</div>';
  setTimeout(() => e.analyse(fen, { depth: 18, multipv: 3, onInfo: L => {
    if (t !== engTok) { e.stop(); return; }
    if (!L[0] || L[0].depth < 6) return;
    $('#lines').innerHTML = `<div class="info">profundidade ${L[0].depth}</div>` + L.filter(Boolean).map(l => `<div class="ln"><span class="sc ${l.cp < 0 ? 'neg' : ''}">${evalTxt(l.cp, l.mate)}</span><span>${pvSan(fen, l.pv, 8)}</span></div>`).join('');
    board.set({ arrows: [[L[0].pv[0], '#3a8ad6', 15, .8]] });
  } }), 60);
}
runner.cb.onFree = fen => runLines(fen);

/* ---------------- painel do modo ---------------- */
function renderMode() {
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
  const r = LS.get('ac_prating', 800), h = LS.get('ac_phist', []), st = LS.get('ac_pstreak', 0);
  let html = '';
  if (mode === 'rated') {
    html = `<div class="bigstat">🧩 ${r} ${lastDelta != null ? `<span class="delta ${lastDelta >= 0 ? 'up' : 'down'}">${lastDelta >= 0 ? '+' : ''}${lastDelta}</span>` : ''}</div>
      <div class="muted" style="text-align:center">Sua pontuação de problemas${st > 1 ? ` · 🔥 ${st} seguidos` : ''}${cur && cur.rating ? ` · este vale <b>${cur.rating}</b>` : ''}</div>
      <div class="hist">${h.slice(-20).map(x => `<span class="${x.ok ? 'ok' : 'bad'}">${x.ok ? '✓' : '✕'}</span>`).join('')}</div>`;
  } else if (mode === 'theme') {
    html = `<div class="chips">${THEME_FILTERS.map(t => `<span class="chip ${t === theme ? 'on' : ''}" data-t="${t}">${themeName(t)}</span>`).join('')}</div>
      <div class="seg" id="diff">${[[-300, 'Fácil'], [0, 'Normal'], [300, 'Difícil']].map(([v, n]) => `<button data-d="${v}" class="${v === diff ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="muted">Treino livre por tema — não mexe na sua pontuação.</div>`;
  } else {
    const L = loadMistakes(); const done = LS.get('ac_mine_done', []).length;
    html = `<div class="muted">Posições das <b>suas partidas</b> onde você errou — ache o lance que você não viu. Toda partida que você revisa (com seu nick preenchido) entra aqui.</div>
      <div class="bigstat">${L.length} <small>erros salvos · ${Math.min(done, L.length)} treinados</small></div>
      <div class="btnrow"><input id="nickIn" placeholder="seu nick" value="${localStorage.getItem('nick') || ''}" style="flex:1;min-width:0"><button class="btn ghost" id="gen">⚙ Gerar das últimas 20 partidas</button></div>
      <div id="genStatus" class="muted"></div>`;
  }
  $('#modeBox').innerHTML = html;
  document.querySelectorAll('#modeBox .chip[data-t]').forEach(c => c.onclick = () => { theme = c.dataset.t; LS.set('ac_ptheme', theme); next(); });
  document.querySelectorAll('#diff button').forEach(b => b.onclick = () => { diff = +b.dataset.d; LS.set('ac_pdiff', diff); next(); });
  const g = $('#gen'); if (g) g.onclick = genMine;
  const ni = $('#nickIn'); if (ni) { ni.oninput = () => localStorage.setItem('nick', ni.value.trim()); ni.onkeydown = e => { if (e.key === 'Enter') genMine(); }; }
}

async function genMine() {
  const nick = ($('#nickIn').value || '').trim(); if (!nick) return toast('Digite seu nick do chess.com.');
  localStorage.setItem('nick', nick);
  const st = $('#genStatus'); const btn = $('#gen'); btn.disabled = true;
  try {
    st.textContent = 'Baixando suas partidas…';
    const games = (await listGames(nick, 2)).slice(0, 20);
    const doneG = new Set(LS.get('ac_mine_games', []));
    const todo = games.filter(g => !doneG.has(g.url));
    if (!todo.length) { st.textContent = 'Suas últimas 20 partidas já foram processadas.'; return; }
    const openings = await fetch('lib/openings.json').then(r => r.json()).catch(() => ({}));
    const pool = new EnginePool(EnginePool.size());
    let added = 0;
    for (let k = 0; k < todo.length; k++) {
      st.textContent = `Analisando partida ${k + 1} de ${todo.length}… (${added} erros encontrados)`;
      try {
        const G = fromPub(todo[k]);
        const { Chess } = await import('../lib/chess.js');
        const idx = G.fens.map((f, i) => i).filter(i => !new Chess(G.fens[i]).isGameOver());
        const lines = G.fens.map(() => []);
        const res = await pool.analyseAll(idx.map(i => G.fens[i]), { depth: 12, multipv: 2 });
        res.forEach((L, j) => lines[idx[j]] = L);
        const R = classify(G, lines, openings);
        added += addMistakesFromReview(G, R, nick);
      } catch (e) { console.warn(e); }
      doneG.add(todo[k].url); LS.set('ac_mine_games', [...doneG]);
    }
    pool.terminate();
    toast(`✅ Pronto! ${added} erros novos das suas partidas viraram problemas.`);
    if (added) next(); else { renderMode(); $('#genStatus').textContent = 'Nenhum erro novo encontrado.'; }
  } catch (e) { st.textContent = 'Erro: ' + e.message; }
  finally { const b = $('#gen'); if (b) b.disabled = false; }
}

/* ---------------- botões ---------------- */
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => { mode = b.dataset.m; history.replaceState(null, '', '?modo=' + mode); next(); });
$('#next').onclick = next;
$('#hint').onclick = () => { if (runner.hint()) rate(false); };
$('#solution').onclick = async () => { if (runner.state === 'user' && !runner.failed) rate(false); await runner.showSolution(); };
$('#retryBtn').onclick = () => { engTok++; $('#lines').innerHTML = ''; const c = cur; c.counted = true; runner.load(c); $('#retryBtn').hidden = true; $('#hint').disabled = false; $('#solution').disabled = false; $('#extra').innerHTML = ''; };
$('#flip').onclick = () => board.set({ flipped: !board.flipped });
document.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (e.key === 'Enter' || e.key === 'ArrowRight') { if (runner.state === 'done' || runner.state === 'free') next(); } });

(async () => {
  PZ = await fetch('lib/puzzles.json').then(r => r.json());
  next();
})();
window.__ac = { runner, board, get cur() { return cur; } };
