// ---------------------------------------------------------------------------
// Tiny procedural sound engine (no external audio assets required)
// ---------------------------------------------------------------------------
const SFX = (() => {
  let ctx = null;
  let muted = (() => {
    try {
      return localStorage.getItem("td_muted") === "1";
    } catch (e) {
      return false;
    }
  })();
  let masterGain = null;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.35;
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function tone({ freq = 440, dur = 0.12, type = "sine", vol = 1, slideTo = null, delay = 0 }) {
    if (muted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise({ dur = 0.15, vol = 0.5, delay = 0, filterFreq = 1200 }) {
    if (muted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const bufferSize = Math.floor(c.sampleRate * dur);
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(masterGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  return {
    setMuted(v) {
      muted = v;
      try {
        localStorage.setItem("td_muted", v ? "1" : "0");
      } catch (e) {
        /* ignore storage errors (e.g. private browsing) */
      }
    },
    isMuted() {
      return muted;
    },
    unlock() {
      ensureCtx();
    },
    shoot(kind) {
      switch (kind) {
        case "archer":
          tone({ freq: 900, slideTo: 500, dur: 0.07, type: "triangle", vol: 0.25 });
          break;
        case "cannon":
          noise({ dur: 0.18, vol: 0.35, filterFreq: 700 });
          tone({ freq: 120, slideTo: 60, dur: 0.15, type: "sine", vol: 0.3 });
          break;
        case "frost":
          tone({ freq: 1400, slideTo: 1800, dur: 0.1, type: "sine", vol: 0.2 });
          break;
        case "sniper":
          tone({ freq: 1800, slideTo: 300, dur: 0.12, type: "sawtooth", vol: 0.22 });
          noise({ dur: 0.06, vol: 0.2, filterFreq: 3000 });
          break;
        case "tesla":
          tone({ freq: 2200, slideTo: 1200, dur: 0.09, type: "square", vol: 0.15 });
          break;
        case "poison":
          tone({ freq: 500, slideTo: 350, dur: 0.14, type: "sine", vol: 0.18 });
          tone({ freq: 650, slideTo: 420, dur: 0.1, type: "sine", vol: 0.1, delay: 0.03 });
          break;
        default:
          tone({ freq: 700, dur: 0.08, vol: 0.2 });
      }
    },
    hit() {
      tone({ freq: 300, slideTo: 150, dur: 0.05, type: "square", vol: 0.12 });
    },
    death() {
      noise({ dur: 0.2, vol: 0.25, filterFreq: 900 });
      tone({ freq: 260, slideTo: 80, dur: 0.22, type: "sawtooth", vol: 0.2 });
    },
    coin() {
      tone({ freq: 1200, dur: 0.05, type: "square", vol: 0.15 });
      tone({ freq: 1600, dur: 0.08, type: "square", vol: 0.15, delay: 0.05 });
    },
    place() {
      tone({ freq: 500, slideTo: 800, dur: 0.1, type: "triangle", vol: 0.25 });
    },
    upgrade() {
      tone({ freq: 500, dur: 0.08, type: "triangle", vol: 0.25 });
      tone({ freq: 700, dur: 0.08, type: "triangle", vol: 0.25, delay: 0.08 });
      tone({ freq: 950, dur: 0.12, type: "triangle", vol: 0.25, delay: 0.16 });
    },
    sell() {
      tone({ freq: 500, slideTo: 250, dur: 0.12, type: "triangle", vol: 0.2 });
    },
    error() {
      tone({ freq: 160, dur: 0.12, type: "square", vol: 0.15 });
    },
    waveStart() {
      tone({ freq: 440, dur: 0.1, type: "triangle", vol: 0.25 });
      tone({ freq: 660, dur: 0.14, type: "triangle", vol: 0.25, delay: 0.1 });
    },
    lifeLost() {
      noise({ dur: 0.25, vol: 0.3, filterFreq: 500 });
      tone({ freq: 200, slideTo: 60, dur: 0.3, type: "sawtooth", vol: 0.25 });
    },
    gameOver() {
      tone({ freq: 440, dur: 0.18, type: "sawtooth", vol: 0.22 });
      tone({ freq: 330, dur: 0.18, type: "sawtooth", vol: 0.22, delay: 0.18 });
      tone({ freq: 220, dur: 0.35, type: "sawtooth", vol: 0.22, delay: 0.36 });
    },
    heal() {
      tone({ freq: 700, slideTo: 900, dur: 0.12, type: "sine", vol: 0.14 });
      tone({ freq: 900, slideTo: 1100, dur: 0.14, type: "sine", vol: 0.12, delay: 0.06 });
    },
    milestone() {
      tone({ freq: 660, dur: 0.1, type: "triangle", vol: 0.22 });
      tone({ freq: 880, dur: 0.1, type: "triangle", vol: 0.22, delay: 0.1 });
      tone({ freq: 1100, dur: 0.18, type: "triangle", vol: 0.22, delay: 0.2 });
    },
    fireball() {
      noise({ dur: 0.22, vol: 0.3, filterFreq: 1400 });
      tone({ freq: 200, slideTo: 500, dur: 0.28, type: "sawtooth", vol: 0.28 });
    },
    levelUp() {
      tone({ freq: 523, dur: 0.1, type: "triangle", vol: 0.25 });
      tone({ freq: 659, dur: 0.1, type: "triangle", vol: 0.25, delay: 0.1 });
      tone({ freq: 784, dur: 0.1, type: "triangle", vol: 0.25, delay: 0.2 });
      tone({ freq: 1047, dur: 0.22, type: "triangle", vol: 0.28, delay: 0.3 });
    },
    retreat() {
      tone({ freq: 700, slideTo: 300, dur: 0.16, type: "sawtooth", vol: 0.16 });
    },
    catchEnemy() {
      tone({ freq: 500, slideTo: 900, dur: 0.1, type: "sine", vol: 0.2 });
      tone({ freq: 900, slideTo: 1300, dur: 0.14, type: "sine", vol: 0.18, delay: 0.09 });
    },
  };
})();
