// Wires the page: config, the renderer (rig or text), the dog, the feed,
// keyboard shortcuts and the debug panel.
(function () {
  'use strict';
  const ns = window.CvDog;

  function config() {
    const c = { ...(window.CVDOG_CONFIG || {}) };
    const q = new URLSearchParams(location.search);
    for (const [k, v] of q) {
      if (['mirror', 'debug', 'ascii', 'captions', 'hints', 'climate'].includes(k)) c[k] = v !== '0' && v !== 'false';
      else if (['stale_ms', 'cold_below', 'hot_above', 'climate_hold_ms'].includes(k)) c[k] = Number(v);
      else c[k] = v;
    }
    const sink = String(c.sink || '').replace(/\/$/, '');
    c.streamUrl = c.stream || `${sink}/subscribe/${encodeURIComponent(c.channel || 'dog')}`;
    c.tempUrl = c.temp_stream || `${sink}/subscribe/${encodeURIComponent(c.temp_channel || 'temp')}`;
    return c;
  }

  const KEYS = [
    ['W', 'wag', { command: 'wag' }],
    ['S', 'sit', { command: 'sit' }],
    ['A', 'stand up', { command: 'stand' }],
    ['B', 'paws up (beg)', { command: 'beg' }],
    ['K', 'bark', { command: 'bark' }],
    ['D', 'play dead', { command: 'play_dead' }],
    ['J', 'jump', { command: 'jump' }],
    ['T', 'turn around', { command: 'turn' }],
    ['←/→', 'walk', null],
    ['⇧←/→', 'run', null],
    ['Space', 'stop', { command: 'stop' }],
    ['I', 'idle', { command: 'idle' }],
    ['1 / 2 / 3', 'pretend 5 / 20 / 35 °C', null],
    ['0', 'real temperature again', null],
    ['O', 'owner found', { command: 'owner', person: 'keyboard' }],
    ['L', 'owner lost', { command: 'owner_lost', person: 'keyboard' }],
    ['G', 'debug panel', null],
    ['H', 'this help', null],
  ];

  // The gestures shown along the bottom: sign, what it is, what the dog does,
  // and the commands that light the tile up.
  const HINTS = [
    ['👍', 'thumb up', 'wags', ['wag']],
    ['✊', 'fist', 'sits', ['sit']],
    ['✋', 'open palm', 'stands up', ['stand']],
    ['🙌', 'both arms up', 'begs', ['beg']],
    ['✊✋', 'fist–palm twice', 'barks', ['bark']],
    ['👎', 'thumb down', 'plays dead', ['play_dead']],
    ['✌️', 'victory', 'jumps', ['jump']],
    ['☝️', 'finger up', 'turns around', ['turn']],
    ['🚶', 'walk sideways', 'walks with you', ['walk', 'run']],
  ];

  async function main() {
    const cfg = config();
    const stage = document.getElementById('stage');
    const debugEl = document.getElementById('debug');
    const helpEl = document.getElementById('help');
    const hintEl = document.getElementById('hint');

    let renderer = null, rendererName = 'ascii';
    if (!cfg.ascii) {
      try {
        const rig = await ns.loadSpriter(cfg.rig);
        renderer = new ns.RigDog(stage, rig);
        rendererName = 'rig';
      } catch (e) {
        console.info('cv-dog: the purchased dog art is not there, using the text dog', e.message || e);
      }
    }
    if (!renderer) renderer = new ns.AsciiDog(stage);
    document.body.dataset.renderer = rendererName;

    const dog = new ns.Dog((a) => renderer.length(a));
    const log = [];
    let owner = null, feedState = 'off', feedDetail = '';

    // A short caption for owner changes: fades in, stays a few seconds, fades out.
    const captionEl = document.getElementById('caption');
    let captionTimer = 0;
    const caption = (text) => {
      if (!cfg.captions) return;
      captionEl.textContent = text;
      captionEl.classList.add('on');
      clearTimeout(captionTimer);
      captionTimer = setTimeout(() => captionEl.classList.remove('on'), 3500);
    };

    const note = (text) => {
      log.unshift(`${new Date().toLocaleTimeString()} ${text}`);
      log.length = Math.min(log.length, 10);
    };

    // Gesture hints: a tile per gesture; the one the dog acts on lights up.
    const hintsEl = document.getElementById('hints');
    const tiles = new Map();
    if (cfg.hints) {
      document.body.classList.add('with-hints');
      const esc0 = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      hintsEl.innerHTML =
        (cfg.hint_note ? `<p class="note">${esc0(cfg.hint_note)}</p>` : '') +
        '<ul>' + HINTS.map(([sign, what, does]) =>
          `<li><span class="sign" aria-hidden="true">${sign}</span><span class="what">${esc0(what)}</span><span class="does">${esc0(does)}</span></li>`).join('') + '</ul>';
      hintsEl.querySelectorAll('li').forEach((li, i) => {
        for (const c of HINTS[i][3]) tiles.set(c, li);
      });
    }
    const light = (command) => {
      const li = tiles.get(command);
      if (!li) return;
      li.classList.remove('hit');
      void li.offsetWidth; // restart the animation
      li.classList.add('hit');
    };

    const apply = (cmd, source) => {
      cmd = { ...cmd };
      light(cmd.command);
      if (cfg.mirror && (cmd.command === 'walk' || cmd.command === 'run')) {
        cmd.direction = cmd.direction === 'right' ? 'left' : 'right';
      }
      if (cmd.command === 'owner') {
        owner = cmd.person ?? owner;
        caption(owner === null || owner === undefined ? 'Following someone new' : `Following person #${owner}`);
      }
      if (cmd.command === 'owner_lost') {
        owner = null;
        caption('Owner left, waiting 5 s');
      }
      const extra = cmd.direction ? ` ${cmd.direction}` : '';
      const who = cmd.person !== undefined && cmd.person !== null ? ` #${cmd.person}` : '';
      note(`${source}: ${cmd.command}${extra}${who}`);
      dog.command(cmd);
    };

    // The weather, from the thermometer's feed (when the scene has one).
    const climate = new ns.Climate({
      coldBelow: cfg.cold_below, hotAbove: cfg.hot_above, holdMs: cfg.climate_hold_ms,
      onChange: (zone, was) => note(`climate: ${was} → ${zone}`),
    });
    const backdrop = new ns.Backdrop();
    const breath = new ns.Breath();
    let tempState = 'off', tempDetail = '', pretend = null;
    const tempFeed = cfg.climate ? new ns.Feed(cfg.tempUrl, {
      onCommand: (cmd) => {
        if (cmd.command === 'temperature' && pretend === null) climate.reading(Number(cmd.object_c));
      },
      onState: (s, d) => { tempState = s; tempDetail = d || ''; },
      onLog: note,
      staleMs: 0,
    }) : null;
    if (tempFeed) tempFeed.start();

    const feed = new ns.Feed(cfg.streamUrl, {
      onCommand: apply,
      onState: (s, d) => { feedState = s; feedDetail = d || ''; },
      onLog: note,
      staleMs: cfg.stale_ms,
    });
    feed.start();

    // Help
    helpEl.innerHTML = '<h2>Keys</h2><table>' + KEYS.map(([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`).join('') + '</table>';
    let debugOn = !!cfg.debug;
    const toggle = (el, on) => el.classList.toggle('on', on);
    toggle(debugEl, debugOn);
    if (cfg.hints) hintEl.classList.add('gone');
    else setTimeout(() => hintEl.classList.add('gone'), 4000);

    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        apply({ command: e.shiftKey ? 'run' : 'walk', direction: k === 'ArrowLeft' ? 'left' : 'right', person: 'keyboard' }, 'key');
        e.preventDefault();
        return;
      }
      if (k === 'G') { debugOn = !debugOn; toggle(debugEl, debugOn); return; }
      if (cfg.climate && ['0', '1', '2', '3'].includes(k)) {
        pretend = { 0: null, 1: 5, 2: 20, 3: 35 }[k];
        note(pretend === null ? 'key: real temperature' : `key: pretend ${pretend} °C`);
        return;
      }
      if (k === 'H' || k === '?') { helpEl.classList.toggle('on'); return; }
      if (k === 'Escape') { helpEl.classList.remove('on'); return; }
      const key = k === ' ' ? 'Space' : k;
      const hit = KEYS.find(([kk, , c]) => kk === key && c);
      if (hit) { apply({ person: 'keyboard', ...hit[2] }, 'key'); e.preventDefault(); }
    });

    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    // The clocks' difference the feed sees (this page's minus the scene's).
    const clockText = (ms) => {
      if (ms === null) return '–';
      const sign = ms < 0 ? '−' : '+';
      const a = Math.abs(ms) / 1000;
      return a < 60 ? `${sign}${a.toFixed(2)} s` : `${sign}${Math.floor(a / 3600)} h ${Math.floor((a % 3600) / 60)} min`;
    };
    let lastDebug = 0;
    const renderDebug = (now) => {
      if (!debugOn || now - lastDebug < 200) return;
      lastDebug = now;
      const v = dog.view();
      debugEl.innerHTML =
        `<div><b>feed</b> <span class="feed-${feedState}">${feedState}</span> ${esc(feedDetail)}</div>` +
        `<div class="url">${esc(cfg.streamUrl)}</div>` +
        `<div><b>dog</b> ${rendererName} · ${esc(v.state)} · ${esc(v.anim)} · ${v.posture}${dog.moving ? ` · ${dog.moving.mode} ${dog.moving.dir}` : ''}</div>` +
        `<div><b>owner</b> ${owner === null ? '–' : '#' + esc(owner)}</div>` +
        `<div><b>clocks</b> ${clockText(feed.fresh.offset())}</div>` +
        (cfg.climate
          ? `<div><b>climate</b> ${esc(climate.zone)}${climate.candidate !== climate.zone ? ` (→ ${esc(climate.candidate)})` : ''} · ` +
            `${climate.celsius === null ? '–' : climate.celsius.toFixed(1) + ' °C'}${pretend !== null ? ' (pretend)' : ''}` +
            ` · <span class="feed-${tempState}">${tempState}</span> ${esc(tempDetail)}</div>`
          : '') +
        `<ol>${log.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>`;
    };

    // Expose a little for tests and the console.
    window.cvdog = { dog, apply, climate, feed: () => ({ state: feedState, detail: feedDetail }), renderer: rendererName, owner: () => owner, log };

    let last = performance.now();
    const frame = (now) => {
      // Never backwards: a browser's first frame time may be earlier than
      // the page's own start (the board's WebView does it).
      const dt = Math.max(0, Math.min(100, now - last));
      last = now;
      dog.update(dt);
      if (pretend !== null) climate.reading(pretend, now);
      climate.update(dt, now);
      backdrop.paint(climate);
      breath.update(dt, climate.breath, renderer.mouth);
      renderer.draw(dog.view(), { w: stage.clientWidth, h: stage.clientHeight },
        { pant: climate.pant, t: now, breath: breath.puffs.length ? breath : null });
      renderDebug(now);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  main();
})();
