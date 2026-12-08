// The weather: the thermometer's readings (a second feed, optional) become
// cold / normal / hot, each counting only once it has held for a moment, and
// the page shows it: the background fades to light blue or reddish orange,
// the dog's breath shows as little clouds in the cold, and it pants in the
// heat.
(function () {
  'use strict';

  /** The background's colours: the page's own, and in the cold and the heat. */
  const COLOURS = {
    normal: { bg: '#f6f3ec', floor: '#e6dfd0' },
    cold: { bg: '#b2d3ee', floor: '#94b8d6' },
    hot: { bg: '#f8ab80', floor: '#e2875c' },
  };

  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (rgb) => `rgb(${rgb.join(',')})`;
  // Moves v towards target by step (never past it, never backwards).
  const approach = (v, target, step) => {
    step = Math.max(0, step) || 0;
    return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
  };

  /**
   * Readings in, a zone out. A reading below `coldBelow` is cold, above
   * `hotAbove` hot, anything else normal; the zone changes only once the
   * readings have stayed in the new one for `holdMs`, so a blip (a hand
   * passing the sensor) changes nothing. With no reading for `staleMs` (the
   * sensor or its feed gone), it's back to normal.
   *
   * `cold` and `hot` (0..1) follow the zone, over `fadeMs`: the background's
   * mix. `breath` and `pant` (0..1) follow it faster: the animations' strength.
   */
  class Climate {
    constructor({ coldBelow = 10, hotAbove = 30, holdMs = 1000, staleMs = 10000, fadeMs = 3000, onChange } = {}) {
      Object.assign(this, { coldBelow, hotAbove, holdMs, staleMs, fadeMs });
      this.onChange = onChange || (() => {});
      this.zone = 'normal';
      this.candidate = 'normal';
      this.since = 0;
      this.celsius = null; // the last reading
      this.at = -Infinity; // when it came (performance.now())
      this.cold = 0;
      this.hot = 0;
      this.breath = 0;
      this.pant = 0;
    }

    zoneOf(c) {
      if (c < this.coldBelow) return 'cold';
      if (c > this.hotAbove) return 'hot';
      return 'normal';
    }

    /** Takes a reading (°C). */
    reading(celsius, now = performance.now()) {
      if (!Number.isFinite(celsius)) return;
      const z = this.zoneOf(celsius);
      if (z !== this.candidate || now - this.at > this.staleMs) {
        this.candidate = z;
        this.since = now;
      }
      this.celsius = celsius;
      this.at = now;
    }

    /** Whether readings are coming. */
    live(now = performance.now()) {
      return now - this.at <= this.staleMs;
    }

    /** Moves time on by `dt` ms. */
    update(dt, now = performance.now()) {
      if (!this.live(now) && this.candidate !== 'normal') {
        this.candidate = 'normal';
        this.since = now - this.holdMs; // no readings: no need to wait
      }
      if (this.candidate !== this.zone && now - this.since >= this.holdMs) {
        const was = this.zone;
        this.zone = this.candidate;
        this.onChange(this.zone, was);
      }
      const fade = dt / this.fadeMs, quick = dt / 600;
      this.cold = approach(this.cold, this.zone === 'cold' ? 1 : 0, fade);
      this.hot = approach(this.hot, this.zone === 'hot' ? 1 : 0, fade);
      this.breath = approach(this.breath, this.zone === 'cold' ? 1 : 0, quick);
      this.pant = approach(this.pant, this.zone === 'hot' ? 1 : 0, quick);
    }
  }

  /**
   * Paints the background: sets the page's --bg and --floor colours from the
   * climate's mix, only when the mix moved (so nothing restyles while it rests).
   */
  class Backdrop {
    constructor(root = document.documentElement) {
      this.root = root;
      this.key = '';
      this.normal = { bg: hex(COLOURS.normal.bg), floor: hex(COLOURS.normal.floor) };
      this.coldC = { bg: hex(COLOURS.cold.bg), floor: hex(COLOURS.cold.floor) };
      this.hotC = { bg: hex(COLOURS.hot.bg), floor: hex(COLOURS.hot.floor) };
    }

    paint(climate) {
      // Eased, so the fade starts and ends softly.
      const ease = (t) => t * t * (3 - 2 * t);
      const c = ease(climate.cold), h = ease(climate.hot);
      const key = `${c.toFixed(3)}/${h.toFixed(3)}`;
      if (key === this.key) return;
      this.key = key;
      if (c === 0 && h === 0) {
        this.root.style.removeProperty('--bg');
        this.root.style.removeProperty('--floor');
        return;
      }
      for (const part of ['bg', 'floor']) {
        const v = mix(mix(this.normal[part], this.coldC[part], c), this.hotC[part], h);
        this.root.style.setProperty(`--${part}`, css(v));
      }
    }
  }

  /**
   * Panting: the jaw opening and closing quickly, the tongue out and the
   * head bobbing, on top of whatever clip plays. A bone adjustment for the
   * Spriter player (`pose(…, adjust)`); `strength` 0..1, `t` in ms.
   * The bones by their timeline names in the purchased rig: bone_017 the
   * jaw, bone_015 the tongue, bone_016 the head.
   */
  function panting(strength, t, anim) {
    if (!(strength > 0)) return null;
    const beat = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 330); // three a second
    return (name, info) => {
      switch (name) {
        case 'bone_017': // the jaw: open, and opening wider on each beat
          if (anim === 'bark') return info; // barking opens it already
          return { ...info, angle: info.angle - strength * (14 + 10 * beat) };
        case 'bone_015': // the tongue: hanging out over the lower teeth, longer
          return { ...info, angle: info.angle - strength * (28 + 4 * beat), scaleX: info.scaleX * (1 + 0.7 * strength) };
        case 'bone_016': // the head: a small bob with each breath
          return { ...info, angle: info.angle + strength * 1.5 * beat };
        default:
          return info;
      }
    };
  }

  /**
   * Breath clouds: soft white puffs from the dog's nose, one breath every
   * couple of seconds, drifting forward and up as they grow and fade.
   * Positions are the canvas's pixels; the renderer says where the nose is
   * (`mouth`: x, y, the way the dog faces, and its size in pixels).
   */
  const BREATH_MS = 2000; // a breath out every 2 s

  class Breath {
    constructor() {
      this.puffs = [];
      this.clock = BREATH_MS - 1; // the first breath at once
    }

    update(dt, strength, mouth) {
      const s = dt / 1000;
      for (const p of this.puffs) {
        p.age += dt;
        p.x += p.vx * s;
        p.y += p.vy * s;
        p.vx *= Math.pow(0.35, s); // the air slows them
        p.vy *= Math.pow(0.6, s);
      }
      this.puffs = this.puffs.filter((p) => p.age < p.life);
      if (!(strength > 0.05) || !mouth) { this.clock = BREATH_MS - 1; return; }
      // Four puffs within the first 0.4 s of each breath.
      const before = this.clock;
      this.clock = (this.clock + dt) % BREATH_MS;
      for (const at of [0, 120, 240, 360]) {
        const crossed = before <= this.clock ? before < at && at <= this.clock : before < at || at <= this.clock;
        if (crossed) this.puff(mouth, strength, at / 360);
      }
    }

    puff(m, strength, k) {
      const u = m.size; // the dog's height in pixels
      this.puffs.push({
        x: m.x, y: m.y,
        vx: m.dir * u * (0.28 + 0.14 * k + 0.06 * Math.random()),
        vy: -u * (0.08 + 0.08 * Math.random()),
        r0: u * 0.03, r1: u * (0.09 + 0.04 * Math.random()),
        age: 0, life: 1500 + 400 * Math.random(),
        alpha: 0.95 * strength,
      });
    }

    draw(ctx) {
      for (const p of this.puffs) {
        const t = p.age / p.life;
        const r = p.r0 + (p.r1 - p.r0) * Math.sqrt(t);
        const a = p.alpha * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
        if (a <= 0 || r <= 0) continue;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(252,254,255,${(a * 0.8).toFixed(3)})`);
        g.addColorStop(1, 'rgba(250,253,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const ns = (window.CvDog = window.CvDog || {});
  ns.Climate = Climate;
  ns.Backdrop = Backdrop;
  ns.Breath = Breath;
  ns.panting = panting;
})();
