// All sound is synthesized with WebAudio: no audio files, no network. The context is
// created on the first user gesture (a browser rule), so every call before that is a
// silent no-op. A short crowd-cheer noise buffer is built once and reused.
export function createAudio() {
  let context = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
      const length = Math.floor(context.sampleRate * 1.2);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Sound is garnish: a failed blip never stops the game.
    }
  }

  function noise(dur, gainValue, filterFreq) {
    const ctx = ensure();
    if (ctx === null || muted || noiseBuffer === null) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
      src.stop(ctx.currentTime + dur);
    } catch {
      // See tone().
    }
  }

  return {
    /** The browser only lets audio start after a gesture; call this from one. */
    unlock() {
      const ctx = ensure();
      if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    kick(power) {
      tone(150 + power * 60, 0.09, 'sine', 0.35, 55);
      noise(0.06, 0.12, 900);
    },
    pass() {
      tone(220, 0.07, 'triangle', 0.18, 140);
    },
    bounce() {
      tone(120, 0.05, 'sine', 0.12, 70);
    },
    whistle(long) {
      tone(2350, long ? 0.7 : 0.22, 'square', 0.1);
      if (long) tone(2350, 0.5, 'square', 0.1);
    },
    cheer() {
      noise(1.6, 0.5, 1100);
      noise(1.1, 0.3, 2400);
    },
    blip() {
      tone(660, 0.06, 'triangle', 0.15, 880);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
