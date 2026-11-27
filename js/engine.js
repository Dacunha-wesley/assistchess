// Stockfish 19 (lite, single-thread WASM) rodando em vários Web Workers em paralelo.
const ENGINE_URL = new URL('../engine/stockfish-19-lite-single.js', import.meta.url).href;

export class Engine {
  constructor() {
    this.w = new Worker(ENGINE_URL);
    this.listeners = [];
    this.w.onmessage = e => { const line = typeof e.data === 'string' ? e.data : String(e.data); for (const l of [...this.listeners]) l(line); };
    this.busy = false;
    this.ready = this._init();
  }
  send(cmd) { this.w.postMessage(cmd); }
  waitFor(pred) {
    return new Promise(res => { const f = l => { if (pred(l)) { this.listeners = this.listeners.filter(x => x !== f); res(l); } }; this.listeners.push(f); });
  }
  async _init() {
    this.send('uci'); await this.waitFor(l => l === 'uciok');
    this.send('setoption name Hash value 16');
    this.send('isready'); await this.waitFor(l => l === 'readyok');
  }
  /** Analisa uma posição. Retorna linhas [{cp, mate, pv:[uci], depth}] com nota do ponto de vista das BRANCAS. */
  async analyse(fen, { depth = 14, multipv = 2, movetime = 0, onInfo = null } = {}) {
    await this.ready;
    const white = fen.split(' ')[1] === 'w';
    const lines = [];
    const onLine = l => {
      if (!l.startsWith('info') || !l.includes(' pv ')) return;
      const d = +(/ depth (\d+)/.exec(l) || [])[1];
      const k = +((/ multipv (\d+)/.exec(l) || [0, 1])[1]);
      const sc = / score (cp|mate) (-?\d+)/.exec(l);
      if (!sc) return;
      let v = +sc[2]; if (!white) v = -v;
      const pv = l.split(' pv ')[1].trim().split(' ');
      lines[k - 1] = { depth: d, cp: sc[1] === 'cp' ? v : (v > 0 ? 10000 - Math.abs(v) : -10000 + Math.abs(v)), mate: sc[1] === 'mate' ? v : null, pv };
      if (onInfo && k === 1) onInfo(lines.slice());
    };
    this.listeners.push(onLine);
    this.send('setoption name MultiPV value ' + multipv);
    this.send('position fen ' + fen);
    this.send(`go depth ${depth}` + (movetime ? ` movetime ${movetime}` : ''));
    const bm = await this.waitFor(l => l.startsWith('bestmove'));
    this.listeners = this.listeners.filter(x => x !== onLine);
    const out = lines.filter(Boolean); out.bestmove = (bm.split(' ')[1] || '').trim();
    return out;
  }
  async stop() { this.send('stop'); }
  async setOption(name, value) { await this.ready; this.send(`setoption name ${name} value ${value}`); }
  terminate() { this.w.terminate(); }
}

export class EnginePool {
  constructor(n) {
    this.n = n; this.engines = Array.from({ length: n }, () => new Engine());
  }
  static size() { const mob = /Android|iPhone|iPad/i.test(navigator.userAgent); return Math.max(2, Math.min(mob ? 4 : 12, navigator.hardwareConcurrency || 4)); }
  /** Analisa todas as posições em paralelo; onResult(i, lines) chamado conforme chegam. */
  async analyseAll(fens, opts, onResult, isCancelled) {
    let next = 0;
    const results = new Array(fens.length);
    const worker = async eng => {
      while (next < fens.length) {
        if (isCancelled && isCancelled()) return;
        const i = next++;
        results[i] = await eng.analyse(fens[i], opts);
        onResult && onResult(i, results[i]);
      }
    };
    await Promise.all(this.engines.map(worker));
    return results;
  }
  terminate() { this.engines.forEach(e => e.terminate()); }
}
