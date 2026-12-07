import { Howl, Howler } from 'howler';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';

export type SfxName =
  | 'pop'
  | 'blow'
  | 'slice'
  | 'popper'
  | 'pen'
  | 'chime'
  | 'redeem'
  | 'birthday';

type DuckReason = 'video' | 'mic';
export type TrackKey = 'intro' | 'cake' | 'timeline' | 'ambient';
type Listener = () => void;

class AudioManager {
  private bgm: Howl | null = null;
  private currentTrack: TrackKey | null = null;
  private started = false;
  private muted = false;
  private baseVolume = siteConfig.audio?.defaultVolume ?? 0.35;
  private activeDucks = new Set<DuckReason>();
  private ctx: AudioContext | null = null;
  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // silent
      }
    });
  }

  private getAudioCtx(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  isStarted(): boolean {
    return this.started;
  }

  private getTrackConfig(key: TrackKey): { src: string; volume: number } | null {
    const tracks = siteConfig.audio?.tracks as
      | Record<TrackKey, { src: string; volume: number }>
      | undefined;
    if (tracks && tracks[key]?.src) {
      return tracks[key];
    }
    if (siteConfig.audio?.bgMusic) {
      return { src: siteConfig.audio.bgMusic, volume: siteConfig.audio.defaultVolume ?? 0.35 };
    }
    return null;
  }

  startMusic(initialTrack: TrackKey = 'intro'): void {
    try {
      this.getAudioCtx();
      if (!this.started) {
        this.started = true;
        track(EC.AUDIO_START);
      }
      this.setTrack(initialTrack);
      this.emit();
    } catch {
      // silent
    }
  }

  setTrack(key: TrackKey): void {
    try {
      if (!this.started) return;
      if (this.currentTrack === key && this.bgm) return;

      const cfg = this.getTrackConfig(key);
      if (!cfg) return;

      // Fade out and stop previous track
      const prev = this.bgm;
      if (prev) {
        try {
          prev.fade(prev.volume(), 0, 450);
          window.setTimeout(() => {
            try {
              prev.stop();
              prev.unload();
            } catch {
              // silent
            }
          }, 480);
        } catch {
          try {
            prev.stop();
          } catch {
            // silent
          }
        }
      }

      this.currentTrack = key;
      this.baseVolume = cfg.volume;
      const target = this.targetVolume();

      const next = new Howl({
        src: [cfg.src],
        loop: true,
        volume: target,
        html5: true,
        onloaderror: () => {
          // Missing audio file — fail silently
        },
        onplayerror: () => {
          next.once('unlock', () => {
            if (!this.muted && this.bgm === next) next.play();
          });
        },
      });
      if (target === 0) {
        next.mute(true);
      }
      this.bgm = next;
      next.play();
      this.emit();
    } catch {
      // silent
    }
  }

  setTrackForScene(sceneKey: string): void {
    if (!this.started) return;
    if (sceneKey === 'intro' || sceneKey === 'balloons') {
      this.setTrack('intro');
    } else if (sceneKey === 'cake') {
      this.setTrack('cake');
    } else if (sceneKey === 'timeline') {
      this.setTrack('timeline');
    } else {
      this.setTrack('ambient');
    }
  }

  private targetVolume(): number {
    if (this.muted) return 0;
    if (this.activeDucks.has('video')) return 0;
    if (this.activeDucks.has('mic')) return 0.04;
    return this.baseVolume;
  }

  toggleMute(): boolean {
    try {
      this.muted = !this.muted;
      Howler.mute(this.muted);
      if (this.bgm) {
        this.bgm.fade(this.bgm.volume(), this.targetVolume(), 250);
      }
      track(EC.MUTE, { state: this.muted ? 'muted' : 'unmuted' });
      this.emit();
    } catch {
      // silent
    }
    return this.muted;
  }

  duck(reason: DuckReason): void {
    try {
      if (this.activeDucks.has(reason)) return;
      this.activeDucks.add(reason);
      if (this.bgm) {
        const target = this.targetVolume();
        if (target === 0) {
          this.bgm.mute(true);
        } else {
          this.bgm.fade(this.bgm.volume(), target, 450);
        }
      }
      track(EC.DUCK, { state: 'start', reason });
    } catch {
      // silent
    }
  }

  unduck(reason: DuckReason): void {
    try {
      if (!this.activeDucks.has(reason)) return;
      this.activeDucks.delete(reason);
      if (this.bgm) {
        const target = this.targetVolume();
        if (!this.muted && target > 0) {
          this.bgm.mute(false);
        }
        this.bgm.fade(this.bgm.volume(), target, 550);
      }
      track(EC.DUCK, { state: 'end', reason });
    } catch {
      // silent
    }
  }

  playSfx(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.getAudioCtx();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      switch (name) {
        case 'pop': {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(120, now + 0.09);
          gain.gain.setValueAtTime(0.24, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.11);
          break;
        }
        case 'chime': {
          const freqs = [659.25, 880, 1174.66];
          freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f, now + idx * 0.07);
            gain.gain.setValueAtTime(0.11, now + idx * 0.07);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.45);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + idx * 0.07);
            osc.stop(now + idx * 0.07 + 0.48);
          });
          break;
        }
        case 'redeem': {
          const freqs = [523.25, 659.25, 783.99, 1046.5];
          freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, now + idx * 0.06);
            gain.gain.setValueAtTime(0.14, now + idx * 0.06);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.35);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + idx * 0.06);
            osc.stop(now + idx * 0.06 + 0.38);
          });
          break;
        }
        case 'pen': {
          const bufferSize = Math.floor(ctx.sampleRate * 0.025);
          const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize) * 0.14;
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 2400;
          const gain = ctx.createGain();
          gain.gain.value = 0.18;
          src.connect(filter).connect(gain).connect(ctx.destination);
          src.start(now);
          break;
        }
        case 'blow': {
          const bufferSize = Math.floor(ctx.sampleRate * 0.35);
          const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / bufferSize);
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 600;
          const gain = ctx.createGain();
          gain.gain.value = 0.2;
          src.connect(filter).connect(gain).connect(ctx.destination);
          src.start(now);
          break;
        }
        case 'slice': {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(900, now);
          osc.frequency.exponentialRampToValueAtTime(260, now + 0.18);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.21);
          break;
        }
        case 'popper': {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(240, now);
          osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
          gain.gain.setValueAtTime(0.22, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.24);
          break;
        }
        case 'birthday': {
          // Gentle music-box "Happy Birthday to you" first phrase
          const notes = [
            { f: 392, t: 0, d: 0.22 },
            { f: 392, t: 0.25, d: 0.18 },
            { f: 440, t: 0.45, d: 0.4 },
            { f: 392, t: 0.9, d: 0.4 },
            { f: 523.25, t: 1.35, d: 0.4 },
            { f: 493.88, t: 1.8, d: 0.7 },
          ];
          notes.forEach((n) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(n.f, now + n.t);
            gain.gain.setValueAtTime(0.14, now + n.t);
            gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + n.t);
            osc.stop(now + n.t + n.d + 0.04);
          });
          break;
        }
      }
    } catch {
      // silent
    }
  }
}

export const audioManager = new AudioManager();
