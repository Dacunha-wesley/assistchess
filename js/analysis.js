// Classificação estilo chess.com + precisão (fórmula do lichess) + explicações do "treinador".
import { Chess } from '../lib/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NOME = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };
const ART = { p: 'seu', n: 'seu', b: 'seu', r: 'sua', q: 'sua', k: 'seu' };

export const TAGS = {
  brilhante:  { sym: '!!', nome: 'Brilhante',   cor: '#26c2a3' },
  otimo:      { sym: '!',  nome: 'Ótimo',       cor: '#749bbf' },
  melhor:     { sym: '★',  nome: 'Melhor',      cor: '#81b64c' },
  excelente:  { sym: '👍', nome: 'Excelente',   cor: '#81b64c' },
  bom:        { sym: '✓',  nome: 'Bom',         cor: '#95b776' },
  teoria:     { sym: '📖', nome: 'Teoria',      cor: '#a88865' },
  imprecisao: { sym: '?!', nome: 'Imprecisão',  cor: '#f7c045' },
  erro:       { sym: '?',  nome: 'Erro',        cor: '#ffa459' },
  perdida:    { sym: '✕',  nome: 'Chance perdida', cor: '#ff7769' },
  capivarada: { sym: '??', nome: 'Capivarada',  cor: '#fa412d' },
};
export const ORDEM = ['brilhante', 'otimo', 'melhor', 'excelente', 'bom', 'teoria', 'imprecisao', 'erro', 'perdida', 'capivarada'];

export const winp = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
export const epd = fen => fen.split(' ').slice(0, 4).join(' ');

export function evalTxt(cp, mate) {
  if (mate !== null && mate !== undefined) return mate === 0 ? (cp > 0 ? '1-0' : '0-1') : (mate > 0 ? 'M' : '-M') + Math.abs(mate);
  const v = cp / 100; return (v > 0 ? '+' : '') + v.toFixed(Math.abs(v) >= 10 ? 0 : 1);
}

function sanOf(fen, uci) {
  try { const c = new Chess(fen); return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }).san; } catch { return uci; }
}
export function pvSan(fen, ucis, max = 10) {
  const c = new Chess(fen); const out = [];
  for (const u of ucis.slice(0, max)) {
    let m; try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); } catch { break; }
    const mn = c.moveNumber() - (m.color === 'b' ? 1 : 0);
    out.push((m.color === 'w' ? mn + '. ' : (out.length === 0 ? mn + '... ' : '')) + m.san);
  }
  return out.join(' ');
}

/** Peça do jogador `color` que ficou "pendurada" (atacada por peça menor ou indefesa) */
function hangingSacrifice(fenAfter, color, movedTo) {
  const c = new Chess(fenAfter); const opp = color === 'w' ? 'b' : 'w';
  let worst = null;
  for (const row of c.board()) for (const sq of row) {
    if (!sq || sq.color !== color || sq.type === 'k' || sq.type === 'p') continue;
    const att = c.attackers(sq.square, opp); if (!att.length) continue;
    const minAtt = Math.min(...att.map(s => VAL[c.get(s).type] || 0));
    const def = c.attackers(sq.square, color).length;
    if (minAtt < VAL[sq.type] || def === 0) { if (!worst || VAL[sq.type] > VAL[worst.type]) worst = sq; }
  }
  return worst;
}

/** Precisão do lichess: média ponderada por volatilidade + média harmônica */
function gameAccuracy(wps, accs, colorIdx) {
  const n = wps.length; const win = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const weights = [];
  for (let i = 0; i < n - 1; i++) {
    const s = Math.max(0, Math.min(n - win, i - Math.floor(win / 2)));
    const w = wps.slice(s, s + win); const m = w.reduce((a, b) => a + b, 0) / w.length;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / w.length);
    weights.push(Math.max(0.5, Math.min(12, sd)));
  }
  const idx = accs.map((_, i) => i).filter(i => i % 2 === colorIdx);
  if (!idx.length) return null;
  const wsum = idx.reduce((a, i) => a + weights[i], 0);
  const wmean = idx.reduce((a, i) => a + accs[i] * weights[i], 0) / wsum;
  const harm = idx.length / idx.reduce((a, i) => a + 1 / Math.max(accs[i], 1), 0);
  return (wmean + harm) / 2;
}

/** game = {startFen, moves:[{uci,san,color,...}], fens:[...], clocks:[]}; lines[i] = linhas da engine na posição i */
export function classify(game, lines, openings) {
  const { fens, moves } = game;
  const pos = fens.map((f, i) => {
    const c = new Chess(f);
    if (c.isCheckmate()) return { cp: c.turn() === 'w' ? -10000 : 10000, mate: 0, lines: [] };
    if (c.isGameOver()) return { cp: 0, mate: null, lines: [] };
    const L = lines[i] || []; const t = L[0] || { cp: 0, mate: null, pv: [] };
    return { cp: t.cp, mate: t.mate, lines: L };
  });
  const wpsWhite = pos.map(p => winp(p.cp));
  const plies = []; let opening = null; let inBook = true;
  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i], color = mv.color, sign = color === 'w' ? 1 : -1;
    const before = pos[i], after = pos[i + 1];
    const best = before.lines[0] ? before.lines[0].pv[0] : null;
    const isBest = best && best.slice(0, 4) === mv.uci.slice(0, 4);
    const wpB = winp(sign * before.cp), wpA = isBest ? wpB : winp(sign * after.cp);
    let loss = Math.max(0, wpB - wpA);
    const key = epd(fens[i + 1]);
    const bookHit = inBook && openings && key in openings;
    if (bookHit && openings[key]) opening = openings[key];
    if (!bookHit) inBook = false;

    let tag;
    if (bookHit && loss < 8) tag = 'teoria';
    else if (isBest) tag = 'melhor';
    else if (loss <= 2) tag = 'excelente';
    else if (loss <= 5) tag = 'bom';
    else if (loss <= 10) tag = 'imprecisao';
    else if (loss <= 20) tag = 'erro';
    else tag = 'capivarada';

    // Chance perdida: o adversário errou feio e você devolveu
    const prev = plies[i - 1];
    if (prev && ['erro', 'capivarada'].includes(prev.tag) && ['imprecisao', 'erro', 'capivarada'].includes(tag) && wpB >= 50) tag = 'perdida';

    // Ótimo / Brilhante
    const legal = new Chess(fens[i]).moves().length;
    if ((tag === 'melhor' || (tag === 'excelente' && loss < 1)) && legal > 1) {
      const second = before.lines[1];
      const gap = second ? wpB - winp(sign * second.cp) : 0;
      const sac = hangingSacrifice(fens[i + 1], color);
      const sacBefore = hangingSacrifice(fens[i], color);
      const isSac = sac && (!sacBefore || VAL[sac.type] > VAL[sacBefore.type]) && !(mv.captured && VAL[mv.captured] >= VAL[sac.type]);
      if (isSac && wpA >= 50 && wpB < 97 && gap >= 5) tag = 'brilhante';
      else if (gap >= 15 && wpB < 90 && wpA > 30 && !(prev && ['erro', 'capivarada', 'perdida'].includes(prev.tag) && mv.captured)) tag = 'otimo';
    }

    const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1));
    plies.push({
      i: i + 1, uci: mv.uci, san: mv.san, color, piece: mv.piece, captured: mv.captured || null,
      fenBefore: fens[i], fenAfter: fens[i + 1], cp: after.cp, mate: after.mate, loss, acc, tag,
      best, bestSan: best && !isBest ? sanOf(fens[i], best) : '', bestPv: before.lines[0] ? before.lines[0].pv : [],
      reply: after.lines[0] ? after.lines[0].pv[0] : null, replyPv: after.lines[0] ? after.lines[0].pv : [],
      bestCp: before.cp, bestMate: before.mate,
      clock: game.clocks[i] ?? null,
    });
  }
  // tempo gasto
  plies.forEach((p, k) => { const q = plies[k - 2]; p.spent = (p.clock != null && q && q.clock != null) ? Math.max(0, q.clock - p.clock + (game.inc || 0)) : null; });
  plies.forEach(p => p.coach = coachText(p));

  const accs = plies.map(p => p.acc);
  const stats = {};
  for (const [c, ci] of [['w', 0], ['b', 1]]) {
    const counts = Object.fromEntries(ORDEM.map(t => [t, 0]));
    plies.filter(p => p.color === c).forEach(p => counts[p.tag]++);
    const a = gameAccuracy(wpsWhite, accs, ci);
    stats[c] = { acc: a == null ? null : a, counts };
  }
  const startTop = pos[0];
  return { plies, stats, opening, start: { cp: startTop.cp, mate: startTop.mate, pv: startTop.lines[0] ? startTop.lines[0].pv : [] }, wps: wpsWhite };
}

function coachText(p) {
  const T = TAGS[p.tag].nome; const s = p.san;
  const opp = p.color === 'w' ? 'b' : 'w';
  let txt = '';
  const replyInfo = () => {
    if (!p.reply) return '';
    if (p.mate !== null && p.mate !== undefined && p.mate !== 0 && Math.sign(p.mate) === (opp === 'w' ? 1 : -1))
      return `Isso permite mate em ${Math.abs(p.mate)}: o adversário começa com <b>${sanOf(p.fenAfter, p.reply)}</b>.`;
    const c = new Chess(p.fenAfter); const tgt = c.get(p.reply.slice(2, 4));
    if (tgt && tgt.color === p.color) return `Isso deixa ${ART[tgt.type]} ${NOME[tgt.type]} vulnerável: o adversário responde <b>${sanOf(p.fenAfter, p.reply)}</b>.`;
    return `A resposta forte do adversário é <b>${sanOf(p.fenAfter, p.reply)}</b>.`;
  };
  const bestInfo = () => {
    if (!p.best || !p.bestSan) return '';
    if (p.bestMate !== null && p.bestMate !== undefined && Math.sign(p.bestMate) === (p.color === 'w' ? 1 : -1))
      return `Você tinha mate em ${Math.abs(p.bestMate)} começando com <b>${p.bestSan}</b>!`;
    const c = new Chess(p.fenBefore); const tgt = c.get(p.best.slice(2, 4));
    if (tgt && tgt.color !== p.color) return `O melhor era <b>${p.bestSan}</b>, ganhando ${tgt.type === 'q' ? 'a' : 'o'} ${NOME[tgt.type]}.`;
    return `O melhor era <b>${p.bestSan}</b>.`;
  };
  switch (p.tag) {
    case 'teoria': txt = `<b>${s}</b> é um lance teórico.`; break;
    case 'brilhante': txt = `<b>${s}</b> é brilhante! Um sacrifício que funciona.`; break;
    case 'otimo': txt = `<b>${s}</b> é ótimo — era praticamente o único lance bom aqui.`; break;
    case 'melhor': txt = `<b>${s}</b> é o melhor lance.`; break;
    case 'excelente': txt = `<b>${s}</b> é excelente. ${bestInfo()}`; break;
    case 'bom': txt = `<b>${s}</b> é bom. ${bestInfo()}`; break;
    case 'imprecisao': txt = `<b>${s}</b> é uma imprecisão. ${bestInfo()}`; break;
    case 'erro': txt = `<b>${s}</b> é um erro. ${replyInfo()} ${bestInfo()}`; break;
    case 'capivarada': txt = `<b>${s}</b> é uma capivarada. ${replyInfo()} ${bestInfo()}`; break;
    case 'perdida': txt = `<b>${s}</b> é uma chance perdida — o adversário tinha acabado de errar. ${bestInfo()}`; break;
  }
  return txt.trim();
}
