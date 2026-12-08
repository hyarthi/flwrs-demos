// The command feed: an SSE stream from the flwrs HTTP push sink, read with
// fetch so every event is seen whatever its `event:` name, with reconnects.
(function () {
  'use strict';

  /** A command from one SSE event's data (json envelope or raw), or null. */
  function decode(text) {
    let v;
    try { v = JSON.parse(text); } catch { return null; }
    if (v && typeof v === 'object' && typeof v.command === 'string') return v;
    // The json envelope: {id, event?, content_type?, data, encoding?}.
    if (v && typeof v === 'object' && typeof v.data === 'string') {
      let inner = v.data;
      if (v.encoding === 'base64') {
        try { inner = new TextDecoder().decode(Uint8Array.from(atob(inner), (c) => c.charCodeAt(0))); } catch { return null; }
      }
      return decode(inner);
    }
    return null;
  }

  /** A command's `time` as epoch ms (number in s or ms, or a date string). */
  function timeOf(cmd) {
    const t = cmd.time;
    if (typeof t === 'number') return t > 1e12 ? t : t * 1000;
    if (typeof t === 'string') { const ms = Date.parse(t); return Number.isNaN(ms) ? null : ms; }
    return null;
  }

  /**
   * Tells stale commands from fresh ones without trusting either clock: the
   * machine that stamps the commands and this one may be hours apart (no
   * network time on a stand). Per connection it keeps the smallest gap seen
   * between this clock and a command's `time`: the clocks' difference plus
   * the fastest delivery, set by the freshest command. A command is stale
   * when it arrives more than `staleMs` later than that. The baseline creeps
   * up by 0.1 ms per second, so slow drift between the clocks never makes
   * every command stale; and if commands keep looking stale for 10 s, one of
   * the clocks was set (a jump), and the gap then becomes the baseline.
   */
  class Freshness {
    constructor(staleMs) {
      this.staleMs = staleMs;
      this.reset();
    }

    reset() {
      this.base = null;   // the smallest gap, ms
      this.at = 0;        // when it was last moved, this page's time
      this.staleSince = null;
    }

    /** Takes a command stamped `t` (epoch ms) into the baseline. */
    observe(t, now = Date.now(), mono = performance.now()) {
      const gap = now - t;
      if (this.base === null) { this.base = gap; this.at = mono; }
      this.base += (mono - this.at) * 1e-4;
      this.at = mono;
      if (gap < this.base) this.base = gap;
      return gap;
    }

    /**
     * How late a command stamped `t` is, in ms, and whether that's stale.
     * `observe` it first (all of a batch, so the newest sets the baseline).
     */
    judge(t, now = Date.now(), mono = performance.now()) {
      const gap = now - t;
      const late = gap - this.base;
      if (!(this.staleMs > 0) || late <= this.staleMs) {
        this.staleSince = null;
        return { late, stale: false };
      }
      if (this.staleSince === null) this.staleSince = mono;
      if (mono - this.staleSince > Freshness.REBASE_MS) {
        this.base = gap;
        this.staleSince = null;
        return { late: 0, stale: false, rebased: true };
      }
      return { late, stale: true };
    }

    /** `observe` + `judge` for one command. */
    check(t, now = Date.now(), mono = performance.now()) {
      this.observe(t, now, mono);
      return this.judge(t, now, mono);
    }

    /** The clocks' difference as last seen (this clock minus theirs), ms, or null. */
    offset() { return this.base; }
  }
  Freshness.REBASE_MS = 10000;

  class Feed {
    constructor(url, { onCommand, onState, onLog, staleMs }) {
      this.url = url;
      this.onCommand = onCommand;
      this.onState = onState || (() => {});
      this.onLog = onLog || (() => {});
      this.fresh = new Freshness(staleMs);
      this.delay = 1000;
      this.stopped = false;
    }

    start() {
      this.connect();
    }

    stop() {
      this.stopped = true;
      if (this.abort) this.abort.abort();
    }

    setState(s, detail) {
      this.state = s;
      this.onState(s, detail);
    }

    async connect() {
      if (this.stopped) return;
      this.setState('connecting');
      this.abort = new AbortController();
      try {
        // No resume after a reconnect: old commands are stale for a live dog.
        const res = await fetch(this.url, { headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: this.abort.signal });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        this.fresh.reset(); // a new connection may follow a clock change
        this.setState('live');
        this.delay = 1000;
        await this.read(res.body.getReader());
        throw new Error('stream ended');
      } catch (e) {
        if (this.stopped) return;
        this.setState('reconnecting', String(e.message || e));
        setTimeout(() => this.connect(), this.delay);
        this.delay = Math.min(10000, this.delay * 2);
      }
    }

    async read(reader) {
      const dec = new TextDecoder();
      let buf = '';
      let ev = { event: '', data: [], id: '' };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buf += dec.decode(value, { stream: true });
        const batch = [];
        let nl;
        while ((nl = buf.search(/\r\n|\r|\n/)) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + (buf.startsWith('\r\n', nl) ? 2 : 1));
          if (line === '') { batch.push(ev); ev = { event: '', data: [], id: '' }; continue; }
          if (line.startsWith(':')) continue; // keep-alive comment
          const i = line.indexOf(':');
          const field = i < 0 ? line : line.slice(0, i);
          let val = i < 0 ? '' : line.slice(i + 1);
          if (val.startsWith(' ')) val = val.slice(1);
          if (field === 'data') ev.data.push(val);
          else if (field === 'event') ev.event = val;
          else if (field === 'id') ev.id = val;
        }
        this.dispatch(batch);
      }
    }

    /** The events read together: all of them are measured before any is judged. */
    dispatch(events) {
      const cmds = [];
      for (const ev of events) {
        if (!ev.data.length) continue;
        if (ev.event === 'flwrs-gap' || ev.event === 'flwrs-lagged') {
          this.onLog(`${ev.event} ${ev.data.join('\n')}`);
          continue;
        }
        const cmd = decode(ev.data.join('\n'));
        if (!cmd) { this.onLog(`ignored: ${ev.data.join(' ').slice(0, 80)}`); continue; }
        const t = timeOf(cmd);
        if (t !== null) this.fresh.observe(t);
        cmds.push([cmd, t]);
      }
      for (const [cmd, t] of cmds) this.deliver(cmd, t);
    }

    deliver(cmd, t) {
      if (t !== null) {
        const f = this.fresh.judge(t);
        if (f.rebased) this.onLog('clock change: new baseline');
        if (f.stale) {
          this.onLog(`stale (${(f.late / 1000).toFixed(1)} s late): ${cmd.command}`);
          return;
        }
      }
      this.onCommand(cmd, 'feed');
    }
  }

  const ns = (window.CvDog = window.CvDog || {});
  ns.Feed = Feed;
  ns.Freshness = Freshness;
  ns.decodeCommand = decode;
})();
