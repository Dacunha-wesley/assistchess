// Busca de partidas: chess.com (API pública), link da partida, ou PGN colado.
import { Chess } from '../lib/chess.js';

const T = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const SQ = i => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1);

async function getJSON(url) {
  const r = await fetch(url);
  if (r.status === 404) throw new Error('Usuário ou partida não encontrado no chess.com.');
  if (!r.ok) throw new Error('chess.com respondeu ' + r.status);
  return r.json();
}

let _local = null;
export async function hasLocalServer() {
  if (_local !== null) return _local;
  try { const r = await fetch('/api/ping', { cache: 'no-store' }); _local = r.ok && (await r.json()).ok === true; } catch { _local = false; }
  return _local;
}

function build(startFen, uciOrSan, headers, clocks, extra = {}) {
  const c = new Chess(startFen);
  const fens = [c.fen()], moves = [];
  for (const m of uciOrSan) {
    let r;
    if (typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) r = c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    else r = c.move(m);
    moves.push({ uci: r.from + r.to + (r.promotion || ''), san: r.san, color: r.color, piece: r.piece, captured: r.captured });
    fens.push(c.fen());
  }
  const tc = String(headers.TimeControl || '');
  const inc = tc.includes('+') ? +tc.split('+')[1] : 0;
  return { headers, startFen, moves, fens, clocks, inc, ...extra };
}

function clkToSec(s) { const p = s.split(':').map(Number); return p.reduce((a, b) => a * 60 + b, 0); }

export function fromPGN(text) {
  const c = new Chess();
  try { c.loadPgn(text.trim()); } catch (e) { throw new Error('PGN inválido: ' + e.message); }
  const headers = c.getHeaders();
  const hist = c.history({ verbose: true });
  if (!hist.length) throw new Error('O PGN não tem lances.');
  const startFen = headers.FEN || hist[0].before;
  const clocks = [...text.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map(m => clkToSec(m[1]));
  const link = headers.Link || '';
  const id = (link.match(/(\d{6,})/) || [])[1] || null;
  return build(startFen, hist.map(h => h.from + h.to + (h.promotion || '')), headers, clocks, { link, id });
}

function decodeTCN(tcn) {
  const out = [];
  for (let i = 0; i < tcn.length; i += 2) {
    let f = T.indexOf(tcn[i]), t = T.indexOf(tcn[i + 1]), promo = '';
    if (t > 63) { promo = 'qnrbkp'[Math.floor((t - 64) / 3)]; t = f + (f < 16 ? -8 : 8) + (t - 64) % 3 - 1; }
    out.push(SQ(f) + SQ(t) + promo);
  }
  return out;
}

export function parseLink(s) {
  const m = s.match(/(\d{6,})/g); if (!m) return null;
  return { id: m[m.length - 1], kind: /daily/.test(s) ? 'daily' : 'live' };
}

/** Lista partidas recentes do usuário (mais novas primeiro). */
export async function listGames(user, months = 2) {
  const { archives } = await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
  const out = [];
  for (const url of archives.slice(-months).reverse()) {
    const { games } = await getJSON(url);
    out.push(...games.filter(g => g.rules === 'chess').reverse());
  }
  return out;
}

async function findInArchives(user, id, maxMonths = 24) {
  const { archives } = await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
  for (const url of archives.slice(-maxMonths).reverse()) {
    const { games } = await getJSON(url);
    const g = games.find(x => (x.url || '').endsWith('/' + id));
    if (g) return g;
  }
  return null;
}

export function fromPub(g) {
  const game = fromPGN(g.pgn);
  game.link = g.url; game.id = (g.url.match(/(\d{6,})/) || [])[1];
  game.timeClass = g.time_class;
  game.ecoUrl = g.eco || '';
  return game;
}

/** Link/ID do chess.com -> partida. Usa o servidor local (se existir) ou procura no histórico do nick. */
export async function fromLink(text, nick, onStatus) {
  const L = parseLink(text); if (!L) throw new Error('Não achei o número da partida nesse link.');
  if (await hasLocalServer()) {
    onStatus && onStatus('Baixando partida do chess.com…');
    const r = await fetch(`/api/cc?id=${L.id}&kind=${L.kind}`);
    if (r.ok) {
      const d = (await r.json()).game; const h = d.pgnHeaders || {};
      const clocks = String(d.moveTimestamps || '').split(',').filter(Boolean).map(x => +x / 10);
      return build(h.FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', decodeTCN(d.moveList), h, clocks,
        { link: `https://www.chess.com/game/${L.kind}/${L.id}`, id: L.id });
    }
  }
  if (!nick) throw new Error('Digite seu nick do chess.com (no campo ao lado) para eu achar essa partida no seu histórico.');
  onStatus && onStatus(`Procurando a partida no histórico de ${nick}…`);
  const g = await findInArchives(nick, L.id);
  if (!g) throw new Error(`Não achei essa partida no histórico de ${nick}. Confere o nick (tem que ser um dos jogadores).`);
  return fromPub(g);
}
