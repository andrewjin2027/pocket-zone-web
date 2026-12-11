import './styles.css';
import { SoundManager } from './audio/SoundManager';
import { RaidInput } from './core/RaidInput';
import { loadPlayerSave } from './core/SaveManager';
import { RaidEngine } from './game/RaidEngine';
import { GameUI } from './ui/GameUI';

function bootstrap(): void {
  const canvas = document.getElementById('raid-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const save = loadPlayerSave();
  const sound = new SoundManager();
  const input = new RaidInput(canvas);

  let ui: GameUI;
  const engine = new RaidEngine(canvas, input, sound, save, {
    onHudSync: (hud) => ui?.syncRaidHud(hud),
    onRaidFinish: (summary) => ui?.showSummary(summary)
  });

  ui = new GameUI(uiRoot, canvas, save, engine, input, sound);

  // Unlock Web Audio API on first pointer/touch interaction
  const unlockOnce = () => {
    sound.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchstart', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('touchstart', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
}

bootstrap();
