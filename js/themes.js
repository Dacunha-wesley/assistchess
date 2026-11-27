// Nomes dos temas (lichess) em português + utilidades de "meus erros".
import { Chess } from '../lib/chess.js';

export const THEMES = {
  mate: 'Xeque-mate', mateIn1: 'Mate em 1', mateIn2: 'Mate em 2', mateIn3: 'Mate em 3', mateIn4: 'Mate em 4', mateIn5: 'Mate em 5+',
  fork: 'Garfo', pin: 'Cravada', skewer: 'Espeto', discoveredAttack: 'Ataque descoberto', discoveredCheck: 'Xeque descoberto', doubleCheck: 'Xeque duplo',
  hangingPiece: 'Peça pendurada', trappedPiece: 'Peça presa', sacrifice: 'Sacrifício', deflection: 'Desvio', attraction: 'Atração',
  clearance: 'Liberação', interference: 'Interferência', intermezzo: 'Lance intermediário', xRayAttack: 'Raio-X', zugzwang: 'Zugzwang',
  capturingDefender: 'Capturar o defensor', quietMove: 'Lance silencioso', defensiveMove: 'Defesa', exposedKing: 'Rei exposto',
  kingsideAttack: 'Ataque na ala do rei', queensideAttack: 'Ataque na ala da dama', attackingF2F7: 'Ataque em f2/f7', advancedPawn: 'Peão avançado',
  promotion: 'Promoção', underPromotion: 'Subpromoção', enPassant: 'En passant', castling: 'Roque',
  backRankMate: 'Mate no corredor', smotheredMate: 'Mate sufocado', anastasiaMate: 'Mate de Anastasia', arabianMate: 'Mate árabe', bodenMate: 'Mate de Boden',
  hookMate: 'Mate do gancho', doubleBishopMate: 'Mate dos dois bispos', dovetailMate: 'Mate da cauda de andorinha', operaMate: 'Mate da ópera',
  pillsburysMate: 'Mate de Pillsbury', epauletteMate: 'Mate da dragona', cornerMate: 'Mate no canto', morphysMate: 'Mate de Morphy',
  opening: 'Abertura', middlegame: 'Meio-jogo', endgame: 'Final', rookEndgame: 'Final de torres', pawnEndgame: 'Final de peões',
  bishopEndgame: 'Final de bispos', knightEndgame: 'Final de cavalos', queenEndgame: 'Final de damas', queenRookEndgame: 'Final dama e torre',
  oneMove: '1 lance', short: 'Curto', long: 'Longo', veryLong: 'Muito longo', crushing: 'Esmagador', advantage: 'Vantagem', equality: 'Igualdade',
  master: 'Partida de mestre', masterVsMaster: 'Mestre x mestre', superGM: 'Super GM',
};
export const themeName = t => THEMES[t] || t;
// temas mostrados como filtros (os mais úteis para treino)
export const THEME_FILTERS = ['mateIn1', 'mateIn2', 'mateIn3', 'fork', 'pin', 'skewer', 'hangingPiece', 'discoveredAttack', 'backRankMate', 'sacrifice',
  'deflection', 'attraction', 'trappedPiece', 'defensiveMove', 'quietMove', 'promotion', 'opening', 'endgame', 'rookEndgame', 'pawnEndgame'];

const KEY = 'ac_myerrors';
// só erros que custaram >=10% de chance de vitória viram problema (os menores são ruído da engine)
export function loadMistakes() { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter(x => x.loss >= 10); } catch { return []; } }
export function saveMistakes(list) { localStorage.setItem(KEY, JSON.stringify(list.slice(-400))); }

/** Extrai os erros do jogador `nick` de uma revisão classificada (R) e salva como problemas. Retorna quantos novos. */
export function addMistakesFromReview(G, R, nick) {
  if (!nick || !R) return 0;
  const n = nick.toLowerCase(); const h = G.headers;
  const myC = (h.White || '').toLowerCase() === n ? 'w' : (h.Black || '').toLowerCase() === n ? 'b' : null;
  if (!myC) return 0;
  const list = loadMistakes(); const have = new Set(list.map(x => x.id));
  let added = 0;
  for (const p of R.plies) {
    if (p.color !== myC || !['erro', 'capivarada', 'perdida'].includes(p.tag) || !p.best || p.loss < 10) continue;
    const id = (G.id || ('g' + [...G.moves.map(m => m.uci).join('')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7).toString(36))) + ':' + p.i;
    if (have.has(id)) continue;
    const opp = myC === 'w' ? h.Black : h.White;
    list.push({ id, fen: p.fenBefore, best: p.best, bestSan: p.bestSan, played: p.san, tag: p.tag, loss: Math.round(p.loss),
      bestCp: p.bestCp, color: myC, vs: opp, date: h.Date || '', link: G.link || '', move: Math.ceil(p.i / 2) });
    added++;
  }
  saveMistakes(list);
  return added;
}
