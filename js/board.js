// Tabuleiro SVG reutilizável (arrastar ou clicar), estilo chess.com.
import { Chess } from '../lib/chess.js';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const pieceImg = c => `pieces/${c === c.toUpperCase() ? 'w' : 'b'}${c.toUpperCase()}.svg`;

export function parseFen(fen) {
  const o = {};
  fen.split(' ')[0].split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { o[String.fromCharCode(97 + f) + (8 - i)] = ch; f++; } } });
  return o;
}

export class Board {
  /** opts: onMove(uci) -> chamado quando o usuário faz um lance legal; canMove(fen) -> bool */
  constructor(svg, opts = {}) {
    this.svg = svg; this.opts = opts;
    this.fen = START; this.flipped = false; this.last = null; this.arrows = []; this.marks = []; this.hl = []; this.dots = true;
    this.sel = null; this.drag = null; this.coords = true;
    svg.setAttribute('viewBox', '0 0 800 800');
    svg.style.touchAction = 'none';
    svg.addEventListener('pointerdown', e => this._down(e));
    svg.addEventListener('pointermove', e => this._move(e));
    svg.addEventListener('pointerup', e => this._up(e));
    svg.addEventListener('contextmenu', e => e.preventDefault());
    this.onSquareClick = null; // modo "visão": clique em casa
    this.draw();
  }
  set(o) { Object.assign(this, o); if ('fen' in o) this.sel = null; this.draw(); }
  sqXY(sq) { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return this.flipped ? [(7 - f) * 100, r * 100] : [f * 100, (7 - r) * 100]; }
  xySq(x, y) { let f = Math.floor(x / 100), r = 7 - Math.floor(y / 100); if (this.flipped) { f = 7 - f; r = 7 - r; } if (f < 0 || f > 7 || r < 0 || r > 7) return null; return String.fromCharCode(97 + f) + (r + 1); }
  pt(e) { const r = this.svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 800, (e.clientY - r.top) / r.height * 800]; }
  legal(sq) { try { return new Chess(this.fen).moves({ square: sq, verbose: true }); } catch { return []; } }
  arrow(u, color, w = 15, op = .8) {
    const [x1, y1] = this.sqXY(u.slice(0, 2)), [x2, y2] = this.sqXY(u.slice(2, 4));
    const ax = x1 + 50, ay = y1 + 50, bx = x2 + 50, by = y2 + 50, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, px = -uy, py = ux;
    const hx = bx - ux * 32, hy = by - uy * 32, h = w * 1.9;
    return `<g opacity="${op}" pointer-events="none"><line x1="${ax + ux * 18}" y1="${ay + uy * 18}" x2="${hx}" y2="${hy}" stroke="${color}" stroke-width="${w}"/><polygon points="${bx - ux * 6},${by - uy * 6} ${hx + px * h},${hy + py * h} ${hx - px * h},${hy - py * h}" fill="${color}"/></g>`;
  }
  draw() {
    const P = parseFen(this.fen); let s = '';
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) s += `<rect x="${f * 100}" y="${r * 100}" width="100" height="100" fill="${(r + f) % 2 ? 'var(--dark)' : 'var(--light)'}"/>`;
    const box = (sq, col, op) => { const [x, y] = this.sqXY(sq); s += `<rect x="${x}" y="${y}" width="100" height="100" fill="${col}" opacity="${op}"/>`; };
    if (this.last) { box(this.last.slice(0, 2), 'var(--hl)', .5); box(this.last.slice(2, 4), 'var(--hl)', .55); }
    for (const [sq, col, op] of this.hl) box(sq, col, op ?? .55);
    if (this.sel) box(this.sel, '#f5f682', .75);
    let c = null; try { c = new Chess(this.fen); } catch { }
    if (c && c.inCheck()) { const k = Object.entries(P).find(([, p]) => p === (c.turn() === 'w' ? 'K' : 'k')); if (k) { const [x, y] = this.sqXY(k[0]); s += `<circle cx="${x + 50}" cy="${y + 50}" r="48" fill="url(#chkg)"/>`; } }
    if (this.coords) for (let i = 0; i < 8; i++) {
      const file = String.fromCharCode(97 + (this.flipped ? 7 - i : i)), rank = this.flipped ? i + 1 : 8 - i;
      s += `<text x="${i * 100 + 95}" y="794" font-size="17" font-weight="700" text-anchor="end" fill="${i % 2 ? 'var(--dark)' : 'var(--light)'}" pointer-events="none">${file}</text>`;
      s += `<text x="4" y="${i * 100 + 19}" font-size="17" font-weight="700" fill="${i % 2 ? 'var(--light)' : 'var(--dark)'}" pointer-events="none">${rank}</text>`;
    }
    for (const [sq, p] of Object.entries(P)) { if (this.drag && this.drag.moved && sq === this.drag.from) continue; const [x, y] = this.sqXY(sq); s += `<image x="${x}" y="${y}" width="100" height="100" href="${pieceImg(p)}" pointer-events="none"/>`; }
    if (this.sel && this.dots) for (const m of this.legal(this.sel)) { const [x, y] = this.sqXY(m.to); s += P[m.to] ? `<circle cx="${x + 50}" cy="${y + 50}" r="44" fill="none" stroke="#0003" stroke-width="10"/>` : `<circle cx="${x + 50}" cy="${y + 50}" r="16" fill="#0003"/>`; }
    for (const a of this.arrows) if (a && a[0]) s += this.arrow(a[0], a[1] || '#3a8ad6', a[2], a[3]);
    for (const m of this.marks) { const [x, y] = this.sqXY(m.sq); const ex = x > 650 ? 58 : 66;
      s += `<g transform="translate(${x + ex},${y - 8})" pointer-events="none"><circle cx="19" cy="19" r="19" fill="${m.color}" stroke="#fff" stroke-width="2.5"/><text x="19" y="26" font-size="${m.sym.length > 1 ? 17 : 20}" font-weight="900" text-anchor="middle" fill="#fff">${m.sym}</text></g>`; }
    s += `<g id="dl"></g><defs><radialGradient id="chkg"><stop offset="0" stop-color="#ff0000"/><stop offset=".5" stop-color="#e70000" stop-opacity=".9"/><stop offset="1" stop-color="#a00" stop-opacity="0"/></radialGradient></defs>`;
    this.svg.innerHTML = s;
  }
  _down(e) {
    const [x, y] = this.pt(e); const sq = this.xySq(x, y); if (!sq) return;
    if (this.onSquareClick) { this.onSquareClick(sq); return; }
    if (this.opts.canMove && !this.opts.canMove(this.fen)) return;
    if (this.sel && this.legal(this.sel).some(m => m.to === sq)) { const f = this.sel; this.sel = null; this._emit(f, sq); return; }
    const lm = this.legal(sq);
    if (!lm.length) { this.sel = null; this.draw(); return; }
    this.sel = sq; this.drag = { from: sq, piece: parseFen(this.fen)[sq], moved: false }; this.draw();
    this.svg.setPointerCapture(e.pointerId);
  }
  _move(e) {
    if (!this.drag) return; const [x, y] = this.pt(e);
    if (!this.drag.moved) { this.drag.moved = true; this.draw(); }
    const L = this.svg.querySelector('#dl'); if (L) L.innerHTML = `<image x="${x - 55}" y="${y - 55}" width="110" height="110" href="${pieceImg(this.drag.piece)}" pointer-events="none"/>`;
  }
  _up(e) {
    if (!this.drag) return; const [x, y] = this.pt(e); const sq = this.xySq(x, y); const d = this.drag; this.drag = null;
    if (d.moved && sq && sq !== d.from && this.legal(d.from).some(m => m.to === sq)) { this.sel = null; this._emit(d.from, sq); return; }
    this.draw();
  }
  _emit(from, to) {
    const m = this.legal(from).find(x => x.to === to);
    const promo = m && m.promotion ? 'q' : '';
    this.opts.onMove && this.opts.onMove(from + to + promo);
  }
}

/** aplica uci num fen e devolve {fen, san, move} */
export function applyUci(fen, uci) {
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  return { fen: c.fen(), san: m.san, move: m, chess: c };
}

export function sizeBoardVar(extraW = 520, extraH = 160) {
  const mobile = innerWidth <= 1000;
  const bs = mobile ? Math.min(document.documentElement.clientWidth - 40, 640) : Math.max(320, Math.min(innerHeight - extraH, innerWidth - extraW));
  document.documentElement.style.setProperty('--bs', Math.floor(bs / 8) * 8 + 'px');
}

/* sons simples (WebAudio), sem arquivos */
let AC = null;
export function sound(kind) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(); o.connect(g); g.connect(AC.destination);
    const t = AC.currentTime; const f = { move: 520, capture: 380, good: 880, bad: 180, end: 660 }[kind] || 500;
    o.type = kind === 'bad' ? 'sawtooth' : 'triangle'; o.frequency.setValueAtTime(f, t);
    if (kind === 'good') o.frequency.linearRampToValueAtTime(1320, t + .15);
    g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + (kind === 'good' ? .25 : .12));
    o.start(t); o.stop(t + .3);
  } catch { }
}
