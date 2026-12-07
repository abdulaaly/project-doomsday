import { Howl, Howler } from 'howler';
import { subscribeSound } from '../combat/combatEvents';
import { useGameStore } from '../store/useGameStore';
import type { AssetsManifest, SoundCue } from '../types/game';

interface AmbientNodes {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  filter: BiquadFilterNode;
  masterGain: GainNode;
}

const CUE_TRACK_MAP: Partial<Record<SoundCue, string[]>> = {
  'ui-click': ['ui-click', 'ui_click', 'click'],
  'hero-switch': ['hero-switch', 'hero_switch', 'switch'],
  'melee-hit': ['melee-hit', 'melee_hit', 'hit'],
  thunder: ['thunder', 'lightning'],
  'shield-throw': ['shield-throw', 'shield_throw', 'shield'],
  'magnetic-pull': ['magnetic-pull', 'magnetic_pull', 'magnet'],
  'optic-beam': ['optic-beam', 'optic_beam', 'beam'],
  'rings-burst': ['rings-burst', 'rings_burst', 'rings'],
  'doom-magic': ['doom-magic', 'doom_magic', 'magic'],
  'shield-break': ['shield-break', 'shield_break', 'shatter'],
  'player-hurt': ['player-hurt', 'player_hurt', 'hurt'],
  'mission-start': ['mission-start', 'mission_start'],
  'mission-clear': ['mission-clear', 'mission_clear'],
  jump: ['jump'],
  dodge: ['dodge', 'dash'],
};

export class SoundManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private howls = new Map<string, Howl>();
  private failedHowls = new Set<string>();
  private initialized = false;
  private manifestLoaded = false;
  private unsubSound: (() => void) | null = null;
  private unsubStore: (() => void) | null = null;
  private gestureAttached = false;
  private ambientNodes: AmbientNodes | null = null;
  private lastCueTimes = new Map<SoundCue, number>();

  private readonly handleUserGesture = (): void => {
    this.unlock();
    this.syncAmbientState();
  };

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.unsubSound = subscribeSound((cue) => {
      this.play(cue);
    });

    this.unsubStore = useGameStore.subscribe((state, prevState) => {
      if (state.muted !== prevState.muted) {
        this.applyMuteState(state.muted);
      }
      if (state.screen !== prevState.screen || state.muted !== prevState.muted) {
        this.syncAmbientState();
      }
    });

    this.applyMuteState(useGameStore.getState().muted);
    this.attachUnlockListeners();
    void this.loadManifestAudio();
  }

  public init(): () => void {
    this.ensureInitialized();
    return () => {
      this.dispose();
    };
  }

  public dispose(): void {
    this.stopAmbientDrone();
    this.unsubSound?.();
    this.unsubSound = null;
    this.unsubStore?.();
    this.unsubStore = null;
    this.detachUnlockListeners();
    for (const howl of this.howls.values()) {
      howl.unload();
    }
    this.howls.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.initialized = false;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.getOrCreateContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        void ctx.resume().catch(() => undefined);
      } catch {
        // Ignore unlock errors in restricted/headless environments
      }
    }
  }

  public play(cue: SoundCue): void {
    if (useGameStore.getState().muted) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prevMs = this.lastCueTimes.get(cue) ?? 0;
    if (nowMs - prevMs < 40) return;
    this.lastCueTimes.set(cue, nowMs);

    const howlKey = this.findHowlKeyForCue(cue);
    if (howlKey) {
      const howl = this.howls.get(howlKey);
      if (howl && !this.failedHowls.has(howlKey)) {
        try {
          howl.play();
          return;
        } catch {
          this.failedHowls.add(howlKey);
        }
      }
    }

    this.playSynth(cue);
  }

  private applyMuteState(muted: boolean): void {
    try {
      Howler.mute(muted);
    } catch {
      // Safe no-op in headless environments
    }
    if (muted) {
      this.stopAmbientDrone();
    }
  }

  private attachUnlockListeners(): void {
    if (this.gestureAttached || typeof window === 'undefined') return;
    this.gestureAttached = true;
    window.addEventListener('pointerdown', this.handleUserGesture, { passive: true });
    window.addEventListener('keydown', this.handleUserGesture, { passive: true });
    window.addEventListener('touchstart', this.handleUserGesture, { passive: true });
  }

  private detachUnlockListeners(): void {
    if (!this.gestureAttached || typeof window === 'undefined') return;
    this.gestureAttached = false;
    window.removeEventListener('pointerdown', this.handleUserGesture);
    window.removeEventListener('keydown', this.handleUserGesture);
    window.removeEventListener('touchstart', this.handleUserGesture);
  }

  private async loadManifestAudio(): Promise<void> {
    if (this.manifestLoaded || typeof fetch !== 'function') return;
    this.manifestLoaded = true;

    try {
      const res = await fetch('/assets-manifest.json');
      if (!res.ok) return;
      const manifest = (await res.json()) as AssetsManifest;
      if (!manifest?.audio || typeof manifest.audio !== 'object') return;

      for (const [key, rawUrl] of Object.entries(manifest.audio)) {
        if (typeof rawUrl !== 'string' || !rawUrl.toLowerCase().endsWith('.mp3')) continue;
        const normalizedUrl = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
        const isAmbient = key.includes('ambient') || key.includes('bgm') || key.includes('music');
        const howl = new Howl({
          src: [normalizedUrl],
          volume: isAmbient ? 0.28 : 0.65,
          loop: isAmbient,
          preload: true,
          onloaderror: () => {
            this.failedHowls.add(key);
          },
          onplayerror: () => {
            this.failedHowls.add(key);
          },
        });
        this.howls.set(key, howl);
      }

      this.syncAmbientState();
    } catch {
      // Zero-asset fallback remains active when manifest is absent or unreachable
    }
  }

  private findHowlKeyForCue(cue: SoundCue): string | null {
    if (this.howls.has(cue) && !this.failedHowls.has(cue)) return cue;
    const aliases = CUE_TRACK_MAP[cue] ?? [];
    for (const alias of aliases) {
      if (this.howls.has(alias) && !this.failedHowls.has(alias)) {
        return alias;
      }
    }
    return null;
  }

  private getOrCreateContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const win = window as Window & { webkitAudioContext?: typeof AudioContext };
    const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      this.ctx = new AudioCtx();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.floor(ctx.sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private syncAmbientState(): void {
    const { screen, muted } = useGameStore.getState();
    const shouldPlay = screen === 'playing' && !muted;

    if (!shouldPlay) {
      this.stopAmbientDrone();
      return;
    }

    const ambientHowlKey = ['ambient', 'bgm', 'incursion'].find(
      (k) => this.howls.has(k) && !this.failedHowls.has(k)
    );
    if (ambientHowlKey) {
      const howl = this.howls.get(ambientHowlKey);
      if (howl && !howl.playing()) {
        try {
          howl.play();
          return;
        } catch {
          this.failedHowls.add(ambientHowlKey);
        }
      } else if (howl?.playing()) {
        return;
      }
    }

    this.startAmbientDrone();
  }

  private startAmbientDrone(): void {
    if (this.ambientNodes) return;
    const ctx = this.getOrCreateContext();
    if (!ctx || ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const masterGain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(36.71, now); // D1
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(55.0, now); // A1

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(160, now);
      filter.Q.setValueAtTime(2.5, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.14, now);
      lfoGain.gain.setValueAtTime(55, now);

      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.032, now + 1.4);

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      lfo.start(now);

      this.ambientNodes = { osc1, osc2, lfo, lfoGain, filter, masterGain };
    } catch {
      this.ambientNodes = null;
    }
  }

  private stopAmbientDrone(): void {
    for (const [key, howl] of this.howls.entries()) {
      if (key.includes('ambient') || key.includes('bgm') || key.includes('music')) {
        if (howl.playing()) howl.stop();
      }
    }

    const nodes = this.ambientNodes;
    if (!nodes || !this.ctx) {
      this.ambientNodes = null;
      return;
    }
    this.ambientNodes = null;

    try {
      const now = this.ctx.currentTime;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setValueAtTime(Math.max(0.0001, nodes.masterGain.gain.value), now);
      nodes.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      const stopAt = now + 0.2;
      nodes.osc1.stop(stopAt);
      nodes.osc2.stop(stopAt);
      nodes.lfo.stop(stopAt);
    } catch {
      // Ignore cleanup errors
    }
  }

  private playSynth(cue: SoundCue): void {
    const ctx = this.getOrCreateContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      try {
        void ctx.resume().catch(() => undefined);
      } catch {
        return;
      }
    }
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;

    switch (cue) {
      case 'ui-click': {
        this.playTone(ctx, 'triangle', 760, 1180, now, 0.055, 0.08);
        break;
      }
      case 'hero-switch': {
        this.playTone(ctx, 'triangle', 330, 495, now, 0.18, 0.09);
        this.playTone(ctx, 'sine', 495, 660, now + 0.05, 0.2, 0.08);
        this.playTone(ctx, 'sine', 660, 990, now + 0.1, 0.22, 0.07);
        break;
      }
      case 'melee-hit': {
        this.playTone(ctx, 'triangle', 170, 52, now, 0.13, 0.2);
        this.playFilteredNoise(ctx, 'bandpass', 900, 1.5, now, 0.09, 0.14);
        break;
      }
      case 'thunder': {
        this.playFilteredNoise(ctx, 'bandpass', 2400, 0.9, now, 0.14, 0.22);
        this.playFilteredNoise(ctx, 'lowpass', 320, 1.2, now + 0.04, 0.52, 0.24);
        this.playTone(ctx, 'sawtooth', 105, 36, now, 0.45, 0.15);
        break;
      }
      case 'shield-throw': {
        this.playFilteredNoise(ctx, 'bandpass', 1800, 2.0, now, 0.18, 0.1);
        this.playTone(ctx, 'sine', 960, 1340, now, 0.16, 0.08);
        this.playTone(ctx, 'triangle', 1480, 1120, now + 0.03, 0.18, 0.06);
        break;
      }
      case 'magnetic-pull': {
        this.playModulatedTone(ctx, 'sawtooth', 120, 230, 18, 28, now, 0.34, 0.12);
        this.playTone(ctx, 'sine', 240, 95, now + 0.05, 0.32, 0.1);
        break;
      }
      case 'optic-beam': {
        this.playTone(ctx, 'sawtooth', 260, 210, now, 0.22, 0.11);
        this.playTone(ctx, 'square', 520, 480, now, 0.2, 0.05);
        this.playFilteredNoise(ctx, 'bandpass', 2800, 2.4, now, 0.2, 0.09);
        break;
      }
      case 'rings-burst': {
        const freqs = [523.25, 659.25, 783.99, 1046.5];
        freqs.forEach((f, idx) => {
          this.playTone(ctx, 'sine', f, f * 1.02, now + idx * 0.035, 0.2, 0.075);
        });
        this.playTone(ctx, 'triangle', 150, 65, now, 0.14, 0.14);
        break;
      }
      case 'doom-magic': {
        this.playModulatedTone(ctx, 'sawtooth', 146.83, 110, 12, 18, now, 0.38, 0.12);
        this.playTone(ctx, 'triangle', 220, 164.81, now + 0.02, 0.34, 0.08);
        this.playFilteredNoise(ctx, 'highpass', 3200, 1.4, now + 0.03, 0.22, 0.07);
        break;
      }
      case 'shield-break': {
        this.playTone(ctx, 'sawtooth', 220, 48, now, 0.32, 0.22);
        this.playFilteredNoise(ctx, 'highpass', 2600, 1.0, now, 0.3, 0.2);
        this.playTone(ctx, 'sine', 1680, 420, now, 0.25, 0.1);
        break;
      }
      case 'player-hurt': {
        this.playTone(ctx, 'sawtooth', 140, 46, now, 0.2, 0.18);
        this.playFilteredNoise(ctx, 'lowpass', 600, 1.2, now, 0.15, 0.14);
        break;
      }
      case 'mission-start': {
        this.playTone(ctx, 'sawtooth', 146.83, 146.83, now, 0.38, 0.09);
        this.playTone(ctx, 'triangle', 220.0, 220.0, now + 0.08, 0.36, 0.09);
        this.playTone(ctx, 'triangle', 293.66, 293.66, now + 0.16, 0.45, 0.1);
        break;
      }
      case 'mission-clear': {
        const notes = [293.66, 369.99, 440.0, 587.33, 659.25];
        notes.forEach((n, idx) => {
          this.playTone(ctx, 'triangle', n, n, now + idx * 0.075, 0.35, 0.085);
        });
        break;
      }
      case 'jump': {
        this.playTone(ctx, 'sine', 180, 410, now, 0.12, 0.09);
        this.playFilteredNoise(ctx, 'bandpass', 1200, 1.4, now, 0.1, 0.05);
        break;
      }
      case 'dodge': {
        this.playFilteredNoise(ctx, 'bandpass', 1600, 1.8, now, 0.15, 0.12);
        this.playTone(ctx, 'sine', 320, 140, now, 0.12, 0.08);
        break;
      }
    }
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakGain, startTime + Math.min(0.02, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    } catch {
      // Ignore audio node errors
    }
  }

  private playModulatedTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    modFreq: number,
    modDepth: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    try {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();

      carrier.type = type;
      carrier.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
      carrier.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(modFreq, startTime);
      modGain.gain.setValueAtTime(modDepth, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      gain.connect(ctx.destination);

      mod.start(startTime);
      carrier.start(startTime);
      mod.stop(startTime + duration + 0.02);
      carrier.stop(startTime + duration + 0.02);
    } catch {
      // Ignore audio node errors
    }
  }

  private playFilteredNoise(
    ctx: AudioContext,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    const buffer = this.getNoiseBuffer(ctx);
    if (!buffer) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, startTime);
      filter.Q.setValueAtTime(q, startTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      src.start(startTime);
      src.stop(startTime + duration + 0.02);
    } catch {
      // Ignore audio node errors
    }
  }
}

export const soundManager = new SoundManager();

export function initSoundManager(): () => void {
  return soundManager.init();
}

export default soundManager;
