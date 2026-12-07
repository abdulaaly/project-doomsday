import { Howl, Howler } from 'howler';
import { subscribeSound, subscribeVoice } from '../combat/combatEvents';
import {
  getAudioPath,
  getManifestAudioMap,
  preloadManifest,
  subscribeManifest,
} from '../entities/AssetLoader';
import { useGameStore } from '../store/useGameStore';
import type { SoundCue, VoiceCue } from '../types/game';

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

const VOICE_TRACK_MAP: Record<VoiceCue, string[]> = {
  'voice-doom-intro': ['voice-doom-intro', 'voice_doom_intro', 'doom-intro'],
  'voice-thor-strike': ['voice-thor-strike', 'voice_thor_strike', 'thor-strike'],
  'voice-magneto-extinction': [
    'voice-magneto-extinction',
    'voice_magneto_extinction',
    'magneto-extinction',
  ],
  'voice-doom-phase': ['voice-doom-phase', 'voice_doom_phase', 'doom-phase'],
  'voice-victory': ['voice-victory', 'voice_victory', 'victory'],
};

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private howls = new Map<string, Howl>();
  private failedHowls = new Set<string>();
  private initialized = false;
  private unsubSound: (() => void) | null = null;
  private unsubVoice: (() => void) | null = null;
  private unsubManifest: (() => void) | null = null;
  private unsubStore: (() => void) | null = null;
  private gestureAttached = false;
  private ambientNodes: AmbientNodes | null = null;
  private lastCueTimes = new Map<string, number>();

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

    this.unsubVoice = subscribeVoice((cue) => {
      this.playVoice(cue);
    });

    this.unsubManifest = subscribeManifest(() => {
      this.syncManifestHowls();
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
    this.syncManifestHowls();
    void preloadManifest().then(() => {
      this.syncManifestHowls();
    });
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
    this.unsubVoice?.();
    this.unsubVoice = null;
    this.unsubManifest?.();
    this.unsubManifest = null;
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
    this.masterBus = null;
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

    const howlKey = this.findHowlKeyForKeys([cue, ...(CUE_TRACK_MAP[cue] ?? [])]);
    if (howlKey && this.tryPlayHowl(howlKey)) {
      return;
    }

    this.playSynth(cue);
  }

  public playVoice(cue: VoiceCue): void {
    if (useGameStore.getState().muted) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prevMs = this.lastCueTimes.get(cue) ?? 0;
    if (nowMs - prevMs < 450) return;
    this.lastCueTimes.set(cue, nowMs);

    const howlKey = this.findHowlKeyForKeys([cue, ...(VOICE_TRACK_MAP[cue] ?? [])]);
    if (howlKey && this.tryPlayHowl(howlKey)) {
      return;
    }

    this.playVoiceSynth(cue);
  }

  private tryPlayHowl(howlKey: string): boolean {
    const howl = this.howls.get(howlKey);
    if (!howl || this.failedHowls.has(howlKey)) return false;
    try {
      howl.play();
      return true;
    } catch {
      this.failedHowls.add(howlKey);
      return false;
    }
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

  private syncManifestHowls(): void {
    const audioMap = getManifestAudioMap();
    if (!audioMap || typeof audioMap !== 'object') return;

    for (const [key, rawUrl] of Object.entries(audioMap)) {
      if (this.howls.has(key) || typeof rawUrl !== 'string') continue;
      const resolvedUrl = getAudioPath(key) ?? rawUrl;
      const lower = resolvedUrl.toLowerCase();
      if (!lower.endsWith('.mp3') && !lower.endsWith('.ogg') && !lower.endsWith('.wav')) {
        continue;
      }
      const isAmbient = key.includes('ambient') || key.includes('bgm') || key.includes('music');
      const isVoice = key.startsWith('voice');
      const howl = new Howl({
        src: [resolvedUrl],
        volume: isAmbient ? 0.28 : isVoice ? 0.85 : 0.65,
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
  }

  private findHowlKeyForKeys(candidates: string[]): string | null {
    for (const key of candidates) {
      if (this.howls.has(key) && !this.failedHowls.has(key)) {
        return key;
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
      const ctx = new AudioCtx();
      this.ctx = ctx;
      try {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, ctx.currentTime);
        comp.knee.setValueAtTime(18, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.attack.setValueAtTime(0.004, ctx.currentTime);
        comp.release.setValueAtTime(0.18, ctx.currentTime);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.92, ctx.currentTime);

        comp.connect(gain);
        gain.connect(ctx.destination);
        this.masterBus = comp;
      } catch {
        this.masterBus = ctx.destination;
      }
      return ctx;
    } catch {
      return null;
    }
  }

  private getOutputBus(ctx: AudioContext): AudioNode {
    return this.masterBus ?? ctx.destination;
  }

  private ensureRunningContext(): AudioContext | null {
    const ctx = this.getOrCreateContext();
    if (!ctx) return null;

    if (ctx.state === 'suspended') {
      try {
        void ctx.resume().catch(() => undefined);
      } catch {
        return null;
      }
    }
    return ctx.state === 'running' ? ctx : null;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.floor(ctx.sampleRate * 1.4);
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
      filter.frequency.setValueAtTime(165, now);
      filter.Q.setValueAtTime(2.6, now);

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
      masterGain.connect(this.getOutputBus(ctx));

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
    const ctx = this.ensureRunningContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (cue) {
      case 'ui-click': {
        this.playTone(ctx, 'triangle', 840, 1320, now, 0.045, 0.075);
        this.playTone(ctx, 'sine', 1680, 1420, now + 0.01, 0.055, 0.04);
        break;
      }
      case 'hero-switch': {
        this.playTone(ctx, 'triangle', 293.66, 440, now, 0.18, 0.09);
        this.playTone(ctx, 'sine', 440, 659.25, now + 0.045, 0.22, 0.08);
        this.playTone(ctx, 'sawtooth', 587.33, 880, now + 0.09, 0.22, 0.05);
        this.playSweptNoise(ctx, 'bandpass', 700, 2600, 1.8, now, 0.2, 0.06);
        break;
      }
      case 'melee-hit': {
        this.playTone(ctx, 'sine', 165, 42, now, 0.14, 0.24);
        this.playTone(ctx, 'triangle', 320, 78, now, 0.09, 0.14);
        this.playFilteredNoise(ctx, 'bandpass', 950, 1.4, now, 0.09, 0.16);
        break;
      }
      case 'thunder': {
        this.playSweptNoise(ctx, 'bandpass', 3600, 620, 1.1, now, 0.22, 0.24);
        this.playFilteredNoise(ctx, 'lowpass', 280, 1.3, now + 0.04, 0.62, 0.25);
        this.playTone(ctx, 'sawtooth', 110, 32, now, 0.52, 0.18);
        this.playTone(ctx, 'sine', 78, 28, now + 0.03, 0.55, 0.2);
        break;
      }
      case 'shield-throw': {
        this.playSweptNoise(ctx, 'bandpass', 1100, 2900, 2.2, now, 0.19, 0.11);
        this.playTone(ctx, 'sine', 980, 1470, now, 0.18, 0.085);
        this.playTone(ctx, 'triangle', 1470, 1180, now + 0.03, 0.2, 0.06);
        this.playTone(ctx, 'sine', 2210, 1760, now + 0.04, 0.15, 0.035);
        break;
      }
      case 'magnetic-pull': {
        this.playModulatedTone(ctx, 'sawtooth', 115, 245, 19, 34, now, 0.36, 0.13);
        this.playTone(ctx, 'sine', 240, 82, now + 0.04, 0.34, 0.11);
        this.playSweptNoise(ctx, 'bandpass', 2400, 480, 3.0, now, 0.3, 0.075);
        break;
      }
      case 'optic-beam': {
        this.playTone(ctx, 'sawtooth', 265, 205, now, 0.24, 0.11);
        this.playTone(ctx, 'sawtooth', 271, 211, now, 0.24, 0.08);
        this.playTone(ctx, 'square', 530, 470, now, 0.22, 0.045);
        this.playFilteredNoise(ctx, 'bandpass', 2950, 2.5, now, 0.22, 0.095);
        break;
      }
      case 'rings-burst': {
        const freqs = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        freqs.forEach((f, idx) => {
          this.playTone(ctx, 'sine', f, f * 1.015, now + idx * 0.03, 0.24, 0.07);
        });
        this.playTone(ctx, 'triangle', 165, 58, now, 0.16, 0.15);
        break;
      }
      case 'doom-magic': {
        this.playModulatedTone(ctx, 'sawtooth', 146.83, 103.83, 14, 22, now, 0.4, 0.13);
        this.playTone(ctx, 'triangle', 220, 155.56, now + 0.02, 0.36, 0.085);
        this.playSweptNoise(ctx, 'highpass', 3600, 1800, 1.6, now + 0.03, 0.24, 0.08);
        break;
      }
      case 'shield-break': {
        this.playTone(ctx, 'sawtooth', 230, 44, now, 0.36, 0.22);
        this.playFilteredNoise(ctx, 'highpass', 2700, 1.1, now, 0.34, 0.2);
        [1860, 1420, 980, 640].forEach((f, idx) => {
          this.playTone(ctx, 'sine', f, f * 0.65, now + idx * 0.025, 0.18, 0.065);
        });
        break;
      }
      case 'player-hurt': {
        this.playTone(ctx, 'sawtooth', 148, 44, now, 0.22, 0.2);
        this.playTone(ctx, 'sine', 95, 38, now, 0.18, 0.18);
        this.playFilteredNoise(ctx, 'lowpass', 640, 1.2, now, 0.16, 0.14);
        break;
      }
      case 'mission-start': {
        this.playTone(ctx, 'sine', 73.42, 55.0, now, 0.55, 0.16);
        this.playTone(ctx, 'sawtooth', 146.83, 146.83, now, 0.42, 0.085);
        this.playTone(ctx, 'triangle', 220.0, 220.0, now + 0.08, 0.4, 0.09);
        this.playTone(ctx, 'triangle', 293.66, 293.66, now + 0.16, 0.48, 0.1);
        break;
      }
      case 'mission-clear': {
        const notes = [293.66, 369.99, 440.0, 587.33, 739.99];
        notes.forEach((n, idx) => {
          this.playTone(ctx, 'triangle', n, n, now + idx * 0.075, 0.38, 0.085);
          this.playTone(ctx, 'sine', n * 2, n * 2, now + idx * 0.075, 0.28, 0.035);
        });
        this.playTone(ctx, 'sine', 73.42, 73.42, now, 0.65, 0.12);
        break;
      }
      case 'jump': {
        this.playTone(ctx, 'sine', 180, 420, now, 0.13, 0.095);
        this.playSweptNoise(ctx, 'bandpass', 750, 1800, 1.5, now, 0.11, 0.055);
        break;
      }
      case 'dodge': {
        this.playSweptNoise(ctx, 'bandpass', 2200, 720, 1.8, now, 0.16, 0.12);
        this.playTone(ctx, 'sine', 340, 130, now, 0.13, 0.085);
        break;
      }
    }
  }

  private playVoiceSynth(cue: VoiceCue): void {
    const ctx = this.ensureRunningContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (cue) {
      case 'voice-doom-intro': {
        // Imperious Latverian bass-baritone + minor brass/choir stinger
        this.playTone(ctx, 'sine', 55.0, 36.71, now, 0.95, 0.2);
        this.playFormantVoice(ctx, 98.0, 82.41, [320, 760, 2200], now, 0.72, 0.13);
        this.playFormantVoice(ctx, 146.83, 146.83, [450, 1020, 2400], now + 0.14, 0.78, 0.09);
        this.playFormantVoice(ctx, 174.61, 164.81, [380, 880, 2300], now + 0.28, 0.72, 0.075);
        this.playSweptNoise(ctx, 'bandpass', 1800, 420, 1.6, now, 0.45, 0.07);
        break;
      }
      case 'voice-thor-strike': {
        // Asgardian thunder horn + heroic fifth choir + crackling storm surge
        this.playTone(ctx, 'sine', 98.0, 49.0, now, 0.75, 0.18);
        this.playFormantVoice(ctx, 196.0, 220.0, [520, 1380, 2600], now, 0.55, 0.11);
        this.playFormantVoice(ctx, 293.66, 329.63, [620, 1540, 2800], now + 0.08, 0.58, 0.09);
        this.playSweptNoise(ctx, 'bandpass', 3200, 750, 1.2, now, 0.3, 0.13);
        break;
      }
      case 'voice-magneto-extinction': {
        // Ominous electromagnetic choir + resonant metallic sweep
        this.playTone(ctx, 'sine', 69.3, 46.25, now, 0.9, 0.19);
        this.playFormantVoice(ctx, 103.83, 98.0, [340, 920, 2250], now, 0.8, 0.12);
        this.playFormantVoice(ctx, 155.56, 146.83, [460, 1180, 2450], now + 0.12, 0.75, 0.09);
        this.playModulatedTone(ctx, 'sawtooth', 207.65, 196.0, 16, 26, now + 0.05, 0.65, 0.065);
        break;
      }
      case 'voice-doom-phase': {
        // Phase-2 arcane escalation roar + emerald surge + dissonant choir
        this.playTone(ctx, 'sine', 65.41, 36.71, now, 0.85, 0.22);
        this.playFormantVoice(ctx, 110.0, 138.59, [420, 1280, 2550], now, 0.65, 0.12);
        this.playFormantVoice(ctx, 164.81, 207.65, [540, 1420, 2700], now + 0.1, 0.7, 0.095);
        this.playSweptNoise(ctx, 'highpass', 3800, 1200, 1.4, now + 0.05, 0.45, 0.11);
        break;
      }
      case 'voice-victory': {
        // Triumphant radiant choir chord + golden harmonic shimmer
        this.playTone(ctx, 'sine', 73.42, 73.42, now, 1.1, 0.17);
        this.playFormantVoice(ctx, 146.83, 146.83, [580, 1140, 2500], now, 0.95, 0.1);
        this.playFormantVoice(ctx, 220.0, 220.0, [640, 1260, 2650], now + 0.08, 0.95, 0.09);
        this.playFormantVoice(ctx, 293.66, 369.99, [700, 1380, 2800], now + 0.18, 1.0, 0.085);
        [587.33, 739.99, 880.0, 1174.66].forEach((f, idx) => {
          this.playTone(ctx, 'sine', f, f, now + 0.12 + idx * 0.06, 0.55, 0.045);
        });
        break;
      }
    }
  }

  private playFormantVoice(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    formants: [number, number, number],
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    try {
      const carrier1 = ctx.createOscillator();
      const carrier2 = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const env = ctx.createGain();

      carrier1.type = 'sawtooth';
      carrier2.type = 'triangle';
      carrier1.frequency.setValueAtTime(Math.max(25, startFreq), startTime);
      carrier1.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), startTime + duration);
      carrier2.frequency.setValueAtTime(Math.max(25, startFreq * 1.006), startTime);
      carrier2.frequency.exponentialRampToValueAtTime(
        Math.max(25, endFreq * 1.006),
        startTime + duration
      );

      vib.type = 'sine';
      vib.frequency.setValueAtTime(5.2, startTime);
      vibGain.gain.setValueAtTime(Math.max(1.2, startFreq * 0.015), startTime);
      vib.connect(vibGain);
      vibGain.connect(carrier1.frequency);
      vibGain.connect(carrier2.frequency);

      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.exponentialRampToValueAtTime(peakGain, startTime + Math.min(0.08, duration * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      const out = this.getOutputBus(ctx);
      const weights = [0.65, 0.35, 0.18];
      formants.forEach((fHz, idx) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(fHz, startTime);
        bp.Q.setValueAtTime(4.5 + idx * 1.5, startTime);

        const fg = ctx.createGain();
        fg.gain.setValueAtTime(weights[idx] ?? 0.25, startTime);

        carrier1.connect(bp);
        carrier2.connect(bp);
        bp.connect(fg);
        fg.connect(env);
      });

      env.connect(out);
      carrier1.start(startTime);
      carrier2.start(startTime);
      vib.start(startTime);
      const stopAt = startTime + duration + 0.03;
      carrier1.stop(stopAt);
      carrier2.stop(stopAt);
      vib.stop(stopAt);
    } catch {
      // Ignore audio node errors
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
      gain.connect(this.getOutputBus(ctx));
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
      gain.connect(this.getOutputBus(ctx));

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
      gain.connect(this.getOutputBus(ctx));

      src.start(startTime);
      src.stop(startTime + duration + 0.02);
    } catch {
      // Ignore audio node errors
    }
  }

  private playSweptNoise(
    ctx: AudioContext,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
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
      filter.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);
      filter.Q.setValueAtTime(q, startTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputBus(ctx));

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
