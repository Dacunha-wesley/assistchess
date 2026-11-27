// Motor de problemas: controla os passos (lance do adversário, lance do usuário, respostas automáticas).
import { applyUci, sound } from './board.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

export class PuzzleRunner {
  /** cb: onTurn(color), onCorrect(), onWrong(uci), onSolved(), checkAlt(fenBefore, uci, pz) -> Promise<bool> */
  constructor(board, cb = {}) { this.board = board; this.cb = cb; this.state = 'idle'; this.token = 0; }

  get userColor() { return this._userColor; }

  async load(pz, { delay = 550 } = {}) {
    const t = ++this.token;
    this.pz = pz; this.step = 0; this.fen = pz.fen; this.last = null; this.hints = 0; this.failed = false; this.state = 'anim';
    const stm = pz.fen.split(' ')[1];
    this._userColor = pz.pre ? (stm === 'w' ? 'b' : 'w') : stm;
    this.board.set({ fen: this.fen, last: null, arrows: [], marks: [], hl: [], flipped: this._userColor === 'b' });
    if (pz.pre) { await wait(delay); if (t !== this.token) return; this._play(pz.moves[0]); this.step = 1; }
    this.state = 'user'; this.cb.onTurn && this.cb.onTurn(this._userColor);
  }
  _play(uci, marks = []) {
    const r = applyUci(this.fen, uci); this.fen = r.fen; this.last = uci;
    this.board.set({ fen: this.fen, last: uci, marks, hl: [], arrows: [] });
    sound(r.move.captured ? 'capture' : 'move');
    return r;
  }
  async userMove(uci) {
    if (this.state === 'free') { try { this._play(uci); this.cb.onFree && this.cb.onFree(this.fen); } catch { } return; }
    if (this.state !== 'user') return;
    const t = this.token;
    const exp = this.pz.moves[this.step];
    let ok = uci.slice(0, 4) === exp.slice(0, 4), played = ok ? exp : uci, finish = false;
    if (!ok) {
      let r; try { r = applyUci(this.fen, uci); } catch { return; }
      if (r.chess.isCheckmate()) { ok = true; finish = true; }
      else if (this.cb.checkAlt && this.pz.moves.length === 1) {
        this.state = 'anim'; this.board.set({ fen: r.fen, last: uci, marks: [] });
        ok = await this.cb.checkAlt(this.fen, uci, this.pz); if (t !== this.token) return;
        finish = ok; this.state = 'user';
      }
    }
    const to = played.slice(2, 4);
    if (ok) {
      this._play(played, [{ sq: to, color: '#81b64c', sym: '✓' }]);
      this.step++;
      if (finish || this.step >= this.pz.moves.length) { this.state = 'done'; sound('good'); this.cb.onSolved && this.cb.onSolved(!this.failed); return; }
      this.cb.onCorrect && this.cb.onCorrect();
      this.state = 'anim'; await wait(450); if (t !== this.token) return;
      this._play(this.pz.moves[this.step]); this.step++;
      if (this.step >= this.pz.moves.length) { this.state = 'done'; sound('good'); this.cb.onSolved && this.cb.onSolved(!this.failed); return; }
      this.state = 'user';
    } else {
      const fenBack = this.fen, lastBack = this.last;
      const r = applyUci(this.fen, uci);
      this.board.set({ fen: r.fen, last: uci, marks: [{ sq: uci.slice(2, 4), color: '#fa412d', sym: '✕' }] });
      sound('bad');
      const first = !this.failed; this.failed = true;
      this.state = 'anim';
      this.cb.onWrong && this.cb.onWrong(uci, first);
      await wait(750); if (t !== this.token) return;
      if (this.state !== 'anim') return;
      this.board.set({ fen: fenBack, last: lastBack, marks: [] });
      this.state = this.cb.stopOnWrong ? 'done' : 'user';
    }
  }
  hint() {
    if (this.state !== 'user') return;
    const exp = this.pz.moves[this.step]; this.hints++;
    const first = !this.failed; this.failed = true;
    if (this.hints === 1) this.board.set({ hl: [[exp.slice(0, 2), '#3a8ad6', .65]] });
    else this.board.set({ arrows: [[exp, '#3a8ad6', 15, .85]] });
    return first;
  }
  async showSolution() {
    if (!['user', 'anim'].includes(this.state)) return;
    const t = ++this.token; const first = !this.failed; this.failed = true; this.state = 'anim';
    while (this.step < this.pz.moves.length) {
      await wait(this.step === 0 ? 100 : 650); if (t !== this.token) return;
      this._play(this.pz.moves[this.step]); this.step++;
    }
    this.state = 'done';
    this.cb.onSolved && this.cb.onSolved(false, true);
    return first;
  }
  free() { this.state = 'free'; }
}
