import type { MediaAsset, TimelineClip, Track } from '../types/editor';

/**
 * Lightweight Web Audio synthesizer for procedural demo score/foley playback.
 * Starts cleanly on user playback gesture and stays silent if muted or unavailable.
 */
export class TimelineAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOsc1: OscillatorNode | null = null;
  private padOsc2: OscillatorNode | null = null;
  private padGain: GainNode | null = null;
  private running = false;

  public start(masterVolume: number): void {
    if (typeof window === 'undefined' || this.running) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = (masterVolume / 100) * 0.14;
      this.masterGain.connect(this.ctx.destination);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.connect(this.masterGain);

      this.padGain = this.ctx.createGain();
      this.padGain.gain.value = 0;
      this.padGain.connect(filter);

      this.padOsc1 = this.ctx.createOscillator();
      this.padOsc1.type = 'sine';
      this.padOsc1.frequency.value = 146.83; // D3
      this.padOsc1.connect(this.padGain);

      this.padOsc2 = this.ctx.createOscillator();
      this.padOsc2.type = 'triangle';
      this.padOsc2.frequency.value = 220.0; // A3
      this.padOsc2.connect(this.padGain);

      this.padOsc1.start();
      this.padOsc2.start();
      this.running = true;
    } catch {
      this.stop();
    }
  }

  public update(params: {
    time: number;
    masterVolume: number;
    muted: boolean;
    tracks: Track[];
    clips: TimelineClip[];
    assets: MediaAsset[];
  }): { leftDb: number; rightDb: number } {
    const { time, masterVolume, muted, tracks, clips } = params;
    const audioTracks = tracks.filter((t) => t.kind === 'audio');
    const anySolo = audioTracks.some((t) => t.solo);

    let activeEnergy = 0;
    for (const track of audioTracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      for (const clip of clips) {
        if (clip.trackId !== track.id) continue;
        if (time >= clip.start && time <= clip.start + clip.duration) {
          const rel = time - clip.start;
          const rem = clip.start + clip.duration - time;
          let fade = 1;
          if (clip.fadeIn > 0 && rel < clip.fadeIn) fade = Math.min(fade, rel / clip.fadeIn);
          if (clip.fadeOut > 0 && rem < clip.fadeOut) fade = Math.min(fade, rem / clip.fadeOut);
          activeEnergy += (clip.volume / 100) * fade;
        }
      }
    }

    const effectiveLevel = muted ? 0 : Math.min(1, activeEnergy) * (masterVolume / 100);

    if (this.ctx && this.padGain && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime((masterVolume / 100) * 0.14, now, 0.04);
      this.padGain.gain.setTargetAtTime(effectiveLevel, now, 0.05);
      if (this.padOsc1 && this.padOsc2) {
        // Gentle chord shift across timeline
        const chordStep = Math.floor(time / 6) % 3;
        const freqs: [number, number][] = [
          [146.83, 220.0],
          [130.81, 196.0],
          [164.81, 246.94],
        ];
        this.padOsc1.frequency.setTargetAtTime(freqs[chordStep][0], now, 0.25);
        this.padOsc2.frequency.setTargetAtTime(freqs[chordStep][1], now, 0.25);
      }
    }

    if (effectiveLevel <= 0.001) {
      return { leftDb: 0, rightDb: 0 };
    }

    const modL = 0.72 + Math.sin(time * 9.3) * 0.18 + Math.cos(time * 4.1) * 0.08;
    const modR = 0.72 + Math.cos(time * 8.7) * 0.18 + Math.sin(time * 3.7) * 0.08;
    return {
      leftDb: Math.min(1, effectiveLevel * modL),
      rightDb: Math.min(1, effectiveLevel * modR),
    };
  }

  public stop(): void {
    try {
      this.padOsc1?.stop();
      this.padOsc2?.stop();
      this.ctx?.close();
    } catch {
      // Ignore audio teardown race
    }
    this.padOsc1 = null;
    this.padOsc2 = null;
    this.padGain = null;
    this.masterGain = null;
    this.ctx = null;
    this.running = false;
  }
}
