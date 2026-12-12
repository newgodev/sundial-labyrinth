// Zero-asset procedural Web Audio synthesizer for Sundial Labyrinth.
// Generates sandstone footsteps, dead-end hollow drafts, brass sonar chimes, masonry breaches,
// sluice gate slides, seal key arpeggios, ward hits, and victory fanfare with zero external files.

export function createAudioEngine() {
  let ctx = null;
  let masterBus = null;
  let muted = false;
  let ambientGain = null;
  let ambientStarted = false;
  let stepParity = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      ctx = new AudioCtor();
      masterBus = ctx.createDynamicsCompressor();
      masterBus.threshold.setValueAtTime(-16, ctx.currentTime);
      masterBus.ratio.setValueAtTime(6, ctx.currentTime);
      masterBus.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (!muted && !ambientStarted && ctx && ctx.state === 'running') startAmbientBed();
      }).catch(() => {});
    } else if (!ambientStarted && ctx.state === 'running') {
      startAmbientBed();
    }
    return ctx;
  }

  function startAmbientBed() {
    if (!ctx || !masterBus || ambientStarted) return;
    ambientStarted = true;
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    ambientGain = ctx.createGain();

    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(65.41, now); // C2 subterranean resonance
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(98.0, now); // G2 subtle fifth

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, now);

    ambientGain.gain.setValueAtTime(0.0001, now);
    ambientGain.gain.linearRampToValueAtTime(muted ? 0.0001 : 0.026, now + 1.4);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(ambientGain);
    ambientGain.connect(masterBus);
    oscA.start(now);
    oscB.start(now);
  }

  function playTone(freq, duration, type = 'sine', volume = 0.12, delay = 0, endFreq = null) {
    const audio = ensureContext();
    if (!audio || !masterBus) return;
    const t0 = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(masterBus);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playNoiseBurst(duration, cutoffHz, volume, delay = 0, q = 1.2) {
    const audio = ensureContext();
    if (!audio || !masterBus) return;
    const t0 = audio.currentTime + delay;
    const frameCount = Math.max(1, Math.floor(audio.sampleRate * duration));
    const buffer = audio.createBuffer(1, frameCount, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (frameCount * 0.42));
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoffHz, t0);
    filter.Q.setValueAtTime(q, t0);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterBus);
    source.start(t0);
  }

  return {
    unlock() {
      ensureContext();
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (ambientGain && ctx) {
        ambientGain.gain.setTargetAtTime(muted ? 0.0001 : 0.028, ctx.currentTime, 0.12);
      }
      return muted;
    },
    playFootstep(inDeadEnd) {
      stepParity = 1 - stepParity;
      const baseHz = inDeadEnd ? (stepParity ? 195 : 175) : (stepParity ? 310 : 275);
      playNoiseBurst(0.065, baseHz * 2.2, inDeadEnd ? 0.045 : 0.036, 0, inDeadEnd ? 2.4 : 1.3);
      if (inDeadEnd) {
        playTone(138, 0.14, 'sine', 0.025, 0.03, 112);
      }
    },
    playSonarPulse() {
      playTone(523.25, 0.55, 'sine', 0.11, 0, 518);
      playTone(783.99, 0.72, 'triangle', 0.075, 0.04, 770);
      playTone(1046.5, 0.65, 'sine', 0.045, 0.11, 1020);
    },
    playWallBreach() {
      playNoiseBurst(0.32, 240, 0.24, 0, 0.8);
      playNoiseBurst(0.22, 620, 0.12, 0.05, 1.4);
      playTone(110, 0.28, 'sawtooth', 0.12, 0, 44);
    },
    playWaystoneDrop() {
      playTone(440, 0.28, 'triangle', 0.085, 0, 554.37);
      playTone(659.25, 0.34, 'sine', 0.075, 0.07);
    },
    playWaystoneRecall() {
      playTone(329.63, 0.26, 'sine', 0.09, 0, 880);
      playTone(659.25, 0.32, 'triangle', 0.07, 0.05, 1174.66);
    },
    playKeyCollect(exitUnlocked) {
      playTone(587.33, 0.24, 'triangle', 0.1, 0);
      playTone(880, 0.3, 'sine', 0.11, 0.08);
      playTone(1174.66, 0.42, 'sine', 0.1, 0.16);
      if (exitUnlocked) {
        playTone(146.83, 0.65, 'sawtooth', 0.07, 0.12, 110);
        playTone(1567.98, 0.6, 'triangle', 0.09, 0.26);
      }
    },
    playSwitchToggle() {
      playNoiseBurst(0.14, 480, 0.1, 0, 1.8);
      playTone(293.66, 0.2, 'square', 0.055, 0.02, 392);
    },
    playShrineRefill() {
      playNoiseBurst(0.24, 950, 0.08, 0, 0.9);
      playTone(392, 0.32, 'sine', 0.08, 0, 587.33);
      playTone(587.33, 0.4, 'triangle', 0.07, 0.1, 783.99);
    },
    playWardHit() {
      playNoiseBurst(0.2, 320, 0.18, 0, 1.1);
      playTone(165, 0.28, 'sawtooth', 0.12, 0, 78);
    },
    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((hz, idx) => {
        playTone(hz, 0.58, idx % 2 === 0 ? 'triangle' : 'sine', 0.095, idx * 0.095);
      });
    },
  };
}
