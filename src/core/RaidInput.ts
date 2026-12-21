export interface RaidInputSnapshot {
  moveX: number;
  moveY: number;
  sprint: boolean;
  mouseScreenX: number;
  mouseScreenY: number;
  usingTouchAim: boolean;
  touchAimAngle: number;
  firingHeld: boolean;
  fireJustPressed: boolean;
  reloadJustPressed: boolean;
  ammoCycleJustPressed: boolean;
  interactJustPressed: boolean;
  bagJustPressed: boolean;
  swapWeaponJustPressed: boolean;
  smartMedJustPressed: boolean;
  bandageJustPressed: boolean;
  healHpJustPressed: boolean;
  antiradJustPressed: boolean;
  grenadeJustPressed: boolean;
  flashbangJustPressed: boolean;
  boltJustPressed: boolean;
  mapJustPressed: boolean;
  autopilotToggleJustPressed: boolean;
  escapeJustPressed: boolean;
}

export class RaidInput {
  private keys = new Set<string>();
  private mouseX = window.innerWidth * 0.5;
  private mouseY = window.innerHeight * 0.5;
  private mouseDown = false;

  // Touch Twin-Stick state
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchAimActive = false;
  public touchAimAngle = 0;
  public touchAutoFiring = false;

  private fireQueued = false;
  private reloadQueued = false;
  private ammoCycleQueued = false;
  private interactQueued = false;
  private bagQueued = false;
  private swapQueued = false;
  private smartMedQueued = false;
  private bandageQueued = false;
  private healHpQueued = false;
  private antiradQueued = false;
  private grenadeQueued = false;
  private flashbangQueued = false;
  private boltQueued = false;
  private mapQueued = false;
  private autopilotQueued = false;
  private escapeQueued = false;

  private canvas: HTMLCanvasElement;
  private active = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.mouseDown = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchAutoFiring = false;
      this.clearQueues();
    }
  }

  private clearQueues(): void {
    this.fireQueued = false;
    this.reloadQueued = false;
    this.ammoCycleQueued = false;
    this.interactQueued = false;
    this.bagQueued = false;
    this.swapQueued = false;
    this.smartMedQueued = false;
    this.bandageQueued = false;
    this.healHpQueued = false;
    this.antiradQueued = false;
    this.grenadeQueued = false;
    this.flashbangQueued = false;
    this.boltQueued = false;
    this.mapQueued = false;
    this.autopilotQueued = false;
    this.escapeQueued = false;
  }

  public isLikelyMobile(): boolean {
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches) {
        return true;
      }
    }
    return window.innerWidth <= 860 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }

  public triggerAction(
    act:
      | 'fire'
      | 'reload'
      | 'ammo_cycle'
      | 'interact'
      | 'bag'
      | 'swap'
      | 'smart_med'
      | 'bandage'
      | 'heal_hp'
      | 'antirad'
      | 'grenade'
      | 'flashbang'
      | 'bolt'
      | 'map'
      | 'autopilot'
      | 'escape'
  ): void {
    if (act === 'fire') this.fireQueued = true;
    else if (act === 'reload') this.reloadQueued = true;
    else if (act === 'ammo_cycle') this.ammoCycleQueued = true;
    else if (act === 'interact') this.interactQueued = true;
    else if (act === 'bag') this.bagQueued = true;
    else if (act === 'swap') this.swapQueued = true;
    else if (act === 'smart_med') this.smartMedQueued = true;
    else if (act === 'bandage') this.bandageQueued = true;
    else if (act === 'heal_hp') this.healHpQueued = true;
    else if (act === 'antirad') this.antiradQueued = true;
    else if (act === 'grenade') this.grenadeQueued = true;
    else if (act === 'flashbang') this.flashbangQueued = true;
    else if (act === 'bolt') this.boltQueued = true;
    else if (act === 'map') this.mapQueued = true;
    else if (act === 'autopilot') this.autopilotQueued = true;
    else if (act === 'escape') this.escapeQueued = true;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const c = e.code;
      const keyLow = (e.key || '').toLowerCase();
      if (c === 'Tab') e.preventDefault();

      // Bulletproof P hotkey (never eaten by sticky keys map after IME/blur/button click!)
      if (!e.repeat && (c === 'KeyP' || keyLow === 'p')) {
        e.preventDefault();
        this.autopilotQueued = true;
        this.keys.add(c);
        return;
      }

      if (!e.repeat || !this.keys.has(c)) {
        if (!e.repeat) {
          if (c === 'KeyR') this.reloadQueued = true;
          else if (c === 'KeyT') this.ammoCycleQueued = true;
          else if (c === 'KeyF' || c === 'KeyE') this.interactQueued = true;
          else if (c === 'Tab' || c === 'KeyI') this.bagQueued = true;
          else if (c === 'KeyQ' || c === 'Digit1' || c === 'Digit2') this.swapQueued = true;
          else if (c === 'Digit3' || c === 'KeyH') this.smartMedQueued = true;
          else if (c === 'Digit4') this.bandageQueued = true;
          else if (c === 'Digit5') this.healHpQueued = true;
          else if (c === 'Digit6') this.antiradQueued = true;
          else if (c === 'KeyG') this.grenadeQueued = true;
          else if (c === 'KeyX') this.flashbangQueued = true;
          else if (c === 'KeyB' || c === 'KeyV') this.boltQueued = true;
          else if (c === 'KeyM') this.mapQueued = true;
          else if (c === 'Escape') this.escapeQueued = true;
        }
      }
      this.keys.add(c);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.touchAimActive = false;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      if (e.button === 0) {
        this.mouseX = e.clientX;
        this.mouseY = e.clientY;
        this.touchAimActive = false;
        this.mouseDown = true;
        this.fireQueued = true;
      } else if (e.button === 2) {
        this.interactQueued = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.touchAutoFiring = false;
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.mouseDown = false;
        this.touchAutoFiring = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        if (Math.abs(e.deltaY) > 6) this.swapQueued = true;
      },
      { passive: true }
    );
  }

  public poll(): RaidInputSnapshot {
    let mx = this.touchMoveX;
    let my = this.touchMoveY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }

    const snap: RaidInputSnapshot = {
      moveX: mx,
      moveY: my,
      sprint:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        Math.hypot(this.touchMoveX, this.touchMoveY) > 0.92,
      mouseScreenX: this.mouseX,
      mouseScreenY: this.mouseY,
      usingTouchAim: this.touchAimActive,
      touchAimAngle: this.touchAimAngle,
      firingHeld: this.mouseDown || this.touchAutoFiring,
      fireJustPressed: this.fireQueued,
      reloadJustPressed: this.reloadQueued,
      ammoCycleJustPressed: this.ammoCycleQueued,
      interactJustPressed: this.interactQueued,
      bagJustPressed: this.bagQueued,
      swapWeaponJustPressed: this.swapQueued,
      smartMedJustPressed: this.smartMedQueued,
      bandageJustPressed: this.bandageQueued,
      healHpJustPressed: this.healHpQueued,
      antiradJustPressed: this.antiradQueued,
      grenadeJustPressed: this.grenadeQueued,
      flashbangJustPressed: this.flashbangQueued,
      boltJustPressed: this.boltQueued,
      mapJustPressed: this.mapQueued,
      autopilotToggleJustPressed: this.autopilotQueued,
      escapeJustPressed: this.escapeQueued
    };

    this.clearQueues();
    return snap;
  }
}
