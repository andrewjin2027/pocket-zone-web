import { AlarmLevel, Rarity } from '../types/game';

export class SoundManager {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private loadingStarted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('pocket_zone_muted_v1') === '1';
    } catch {
      this.muted = false;
    }
  }

  private readonly files: Record<string, string> = {
    ambience: './audio/ambience.mp3',
    handgun_fire: './audio/handgun_fire.mp3',
    handgun_reload: './audio/handgun_reload.mp3',
    shotgun_fire: './audio/shotgun_fire.mp3',
    shotgun_reload: './audio/shotgun_reload.mp3',
    smg_fire: './audio/tmp_fire.mp3',
    smg_reload: './audio/tmp_reload.mp3',
    rifle_fire: './audio/rifle_fire.mp3',
    rifle_reload: './audio/rifle_reload.mp3',
    heavy_fire: './audio/magnum_fire.mp3',
    heavy_reload: './audio/magnum_reload.mp3',
    hit_flesh: './audio/hit_flesh.mp3',
    infected: './audio/infected.mp3',
    player_hurt: './audio/player_hurt.mp3',
    heal: './audio/heal.mp3',
    pickup: './audio/pickup.mp3',
    ammo_pickup: './audio/ammo_pickup.mp3',
    door_open: './audio/door_open.mp3',
    explosion: './audio/explosion.mp3',
    step_dirt: './audio/step_dirt.mp3',
    step_wood: './audio/step_wood.mp3',
    ui_click: './audio/typewriter.mp3',
    quest_done: './audio/puzzle_solved.mp3',
    alarm_bell: './audio/puzzle_error.mp3'
  };

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this.preloadAll();
    }
  }

  private preloadAll(): void {
    if (!this.ctx) return;
    for (const [key, url] of Object.entries(this.files)) {
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((ab) => this.ctx!.decodeAudioData(ab))
        .then((buf) => this.buffers.set(key, buf))
        .catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem('pocket_zone_muted_v1', m ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setValueAtTime(m ? 0 : 0.16, this.ctx.currentTime);
    }
  }

  private playBuffer(key: string, volume = 0.5, playbackRate = 1.0): boolean {
    if (this.muted) return true;
    this.unlock();
    if (!this.ctx) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
    return true;
  }

  public startAmbient(): void {
    this.unlock();
    if (!this.ctx || this.ambientSource) return;
    const buf = this.buffers.get('ambience');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.16;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
    this.ambientSource = src;
    this.ambientGain = gain;
  }

  public stopAmbient(): void {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {
        // ignore
      }
      this.ambientSource = null;
      this.ambientGain = null;
    }
  }

  public playGunshot(
    kind: 'handgun' | 'shotgun' | 'smg' | 'rifle' | 'heavy',
    silenced = false,
    distanceFactor = 1.0
  ): void {
    if (this.muted) return;
    if (silenced) {
      // Crisp suppressed VSS "thwip" synth + subtle mechanical click
      this.playSuppressedShot(0.42 * distanceFactor);
      return;
    }
    const key = `${kind}_fire`;
    const vol = (kind === 'shotgun' || kind === 'heavy' ? 0.58 : 0.46) * distanceFactor;
    const rate = 0.95 + Math.random() * 0.1;
    if (!this.playBuffer(key, vol, rate)) {
      this.playTone(150, 50, 0.09, 'sawtooth', vol * 0.5);
    }
  }

  private playSuppressedShot(vol: number): void {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.065);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playReload(kind: 'handgun' | 'shotgun' | 'smg' | 'rifle' | 'heavy'): void {
    this.playBuffer(`${kind}_reload`, 0.48, 1.0);
  }

  public playEmptyClick(): void {
    this.playTone(720, 420, 0.04, 'square', 0.18);
  }

  public playHitFlesh(): void {
    if (!this.playBuffer('hit_flesh', 0.42, 0.92 + Math.random() * 0.18)) {
      this.playTone(120, 60, 0.05, 'triangle', 0.2);
    }
  }

  public playZombieGroan(distanceFactor = 1.0): void {
    this.playBuffer('infected', 0.34 * distanceFactor, 0.85 + Math.random() * 0.3);
  }

  public playPlayerHurt(): void {
    this.playBuffer('player_hurt', 0.55, 1.0);
  }

  public playHeal(): void {
    this.playBuffer('heal', 0.5, 1.1);
  }

  public playPickup(isAmmo = false): void {
    if (!this.playBuffer(isAmmo ? 'ammo_pickup' : 'pickup', 0.48, 1.05)) {
      this.playTone(580, 860, 0.07, 'sine', 0.2);
    }
  }

  public playDoor(): void {
    this.playBuffer('door_open', 0.45, 1.05);
  }

  public playExplosion(): void {
    if (!this.playBuffer('explosion', 0.72, 0.95)) {
      this.playTone(95, 30, 0.35, 'sawtooth', 0.5);
    }
  }

  public playFootstep(indoors: boolean): void {
    this.playBuffer(indoors ? 'step_wood' : 'step_dirt', 0.2, 0.92 + Math.random() * 0.16);
  }

  public playUiClick(): void {
    if (!this.playBuffer('ui_click', 0.32, 1.15)) {
      this.playTone(620, 700, 0.03, 'sine', 0.12);
    }
  }

  /**
   * Soft tactile UI reject thud (replaces the old alarm-like error buzzer for full backpack / invalid actions!)
   */
  public playError(): void {
    if (this.muted) return;
    this.playTone(230, 155, 0.055, 'triangle', 0.16);
    setTimeout(() => {
      this.playTone(165, 115, 0.07, 'sine', 0.14);
    }, 55);
  }

  /**
   * Multi-tier Security Alarm Bell (repurposes the iconic ./audio/puzzle_error.mp3 klaxon/buzzer!)
   * - minor: 1 quick anti-theft buzz
   * - security: 2 rapid garrison alarm rings
   * - lockdown: 3 urgent high-stakes red-alert klaxon rings!
   */
  public playAlarm(level: AlarmLevel): void {
    if (this.muted) return;
    this.unlock();
    const pulses = level === 'lockdown' ? 3 : level === 'security' ? 2 : 1;
    const rate = level === 'lockdown' ? 1.12 : level === 'security' ? 1.04 : 0.96;
    const vol = level === 'lockdown' ? 0.68 : level === 'security' ? 0.56 : 0.44;
    const gapMs = level === 'lockdown' ? 340 : 390;

    for (let i = 0; i < pulses; i++) {
      setTimeout(() => {
        if (!this.playBuffer('alarm_bell', vol, rate)) {
          this.playTone(level === 'lockdown' ? 780 : 620, 440, 0.24, 'sawtooth', vol * 0.45);
        }
        if (level === 'lockdown') {
          this.playTone(280, 190, 0.26, 'sawtooth', 0.18);
        }
      }, i * gapMs);
    }
  }

  /**
   * Flashbang detonation bang + realistic fading high-pitched tinnitus ring when player is blinded!
   */
  public playFlashbangDetonate(blindIntensity: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    // Sharp concussive bang
    if (!this.playBuffer('explosion', 0.55, 1.55)) {
      this.playTone(420, 65, 0.16, 'sawtooth', 0.35);
    }
    this.playTone(1800, 180, 0.09, 'square', 0.22);

    // High-pitched ear-ringing tinnitus fade when directly flashed!
    if (blindIntensity > 0.25) {
      const now = this.ctx.currentTime;
      const dur = 1.6 + blindIntensity * 2.2;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3450, now);
      osc.frequency.exponentialRampToValueAtTime(2850, now + dur);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(Math.min(0.14, 0.04 + blindIntensity * 0.1), now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
  }

  /**
   * Subtle electronic static crackle when a nearby Boss jams the tactical radar!
   */
  public playRadarJamStatic(): void {
    if (this.muted) return;
    this.playTone(120 + Math.random() * 160, 80, 0.05, 'sawtooth', 0.045);
  }

  /**
   * Electronic Keycard Reader swipe chime (ok = crisp access-granted double-chirp + bolt unlock;
   * denied = short electronic access-denied buzz)
   */
  public playKeycardSwipe(ok: boolean): void {
    if (this.muted) return;
    if (ok) {
      this.playTone(980, 1280, 0.06, 'sine', 0.22);
      setTimeout(() => this.playTone(1480, 1760, 0.1, 'triangle', 0.24), 75);
      setTimeout(() => this.playDoor(), 160);
    } else {
      this.playTone(340, 260, 0.08, 'square', 0.16);
      setTimeout(() => this.playTone(250, 180, 0.1, 'square', 0.16), 95);
    }
  }

  public playQuestComplete(): void {
    this.playBuffer('quest_done', 0.55, 1.0);
  }

  /**
   * Iconic S.T.A.L.K.E.R. / Pocket Zone Geiger Counter Radioactive Click!
   */
  public playGeigerClick(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400 + Math.random() * 900, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.014);
  }

  /**
   * Magnifying glass search wheel tick + High-value "大红出货" reveal fanfare!
   */
  public playSearchTick(): void {
    this.playTone(480, 540, 0.025, 'sine', 0.08);
  }

  public playLootReveal(rarity: Rarity): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    if (rarity === 'mythic' || rarity === 'legendary') {
      // Thrilling Tarkov / Delta Force high-value gold/red loot chime!
      const notes = rarity === 'mythic' ? [587.33, 739.99, 880, 1174.66] : [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        setTimeout(() => {
          this.playTone(freq, freq * 1.01, 0.22, 'triangle', rarity === 'mythic' ? 0.3 : 0.22);
        }, idx * 70);
      });
    } else if (rarity === 'epic' || rarity === 'rare') {
      this.playTone(520, 780, 0.11, 'triangle', 0.18);
    } else {
      this.playTone(420, 500, 0.045, 'sine', 0.11);
    }
  }

  public playBoltClink(): void {
    this.playTone(1650, 920, 0.06, 'triangle', 0.16);
  }

  public playAnomalyZap(): void {
    this.playTone(680, 140, 0.2, 'sawtooth', 0.28);
  }

  public playExtractBeacon(): void {
    this.playTone(880, 880, 0.07, 'sine', 0.14);
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    vol: number
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }
}
