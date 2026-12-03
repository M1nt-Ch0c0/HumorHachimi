import type { IInputManager, InputSnapshot } from '@/types/game';

type VirtualAction =
  | 'dodge'
  | 'light'
  | 'heavy'
  | 'haqi'
  | 'gum'
  | 'ult'
  | 'finisher'
  | 'menu'
  | 'confirm';

/**
 * Unified input controller for HumorHachimi.
 *
 * Bindings:
 * - WASD / Arrow keys: Move
 * - Space / Shift: Dodge / Liquid Cat Slide / Jump
 * - J / Left Click: Light Attack (空气猫拳)
 * - K / Right Click: Heavy Attack (老吴撼地掌)
 * - Q: Haqi Wave (哈气波)
 * - E: Chew Gum Heal (嚼口香糖回血)
 * - R: Cardboard Box / Six Roots Ultimate (幽闭纸箱/六根奥义)
 * - Tab / M / Escape: Encyclopedia / Pause Menu
 * - Enter: Confirm / Skip cutscene prompt
 *
 * Also exposes virtual axis & action hooks for touch/mobile controls.
 */
export class InputManager implements IInputManager {
  private readonly keysDown = new Set<string>();
  private readonly pressedThisFrame = new Set<VirtualAction>();
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private virtualAxisX = 0;
  private virtualAxisZ = 0;
  private enabled = true;
  private attachedTarget: HTMLElement | null = null;
  private attached = false;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (this.isEditableTarget(e.target)) return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    const isFresh = !this.keysDown.has(code);
    this.keysDown.add(code);

    if (!isFresh) return;

    switch (code) {
      case 'Space':
      case 'ShiftLeft':
      case 'ShiftRight':
        this.pressedThisFrame.add('dodge');
        break;
      case 'KeyJ':
        this.pressedThisFrame.add('light');
        break;
      case 'KeyK':
        this.pressedThisFrame.add('heavy');
        break;
      case 'KeyQ':
        this.pressedThisFrame.add('haqi');
        break;
      case 'KeyE':
        this.pressedThisFrame.add('gum');
        break;
      case 'KeyR':
        this.pressedThisFrame.add('ult');
        break;
      case 'KeyF':
        this.pressedThisFrame.add('finisher');
        break;
      case 'Tab':
      case 'KeyM':
      case 'Escape':
        this.pressedThisFrame.add('menu');
        break;
      case 'Enter':
        this.pressedThisFrame.add('confirm');
        break;
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    if (!this.enabled) return;
    if (this.isInteractiveUiTarget(e.target)) return;

    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.pressedThisFrame.add('light');
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.pressedThisFrame.add('heavy');
    }
  };

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
    } else if (e.button === 2) {
      this.mouseRightHeld = false;
    }
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    if (!this.isInteractiveUiTarget(e.target)) {
      e.preventDefault();
    }
  };

  private readonly handleFocusLoss = (): void => {
    this.clearHeldState();
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.clearHeldState();
    }
  };

  attach(target?: HTMLElement): void {
    if (this.attached || typeof window === 'undefined') return;
    this.attachedTarget = target ?? document.body;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleFocusLoss);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.attachedTarget.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.attachedTarget.addEventListener('contextmenu', this.handleContextMenu);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleFocusLoss);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.attachedTarget) {
      this.attachedTarget.removeEventListener('mousedown', this.handleMouseDown);
      this.attachedTarget.removeEventListener('contextmenu', this.handleContextMenu);
    }
    window.removeEventListener('mouseup', this.handleMouseUp);

    this.clearHeldState();
    this.attachedTarget = null;
    this.attached = false;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearHeldState();
    }
  }

  setVirtualAxis(x: number, z: number): void {
    this.virtualAxisX = Math.max(-1, Math.min(1, x));
    this.virtualAxisZ = Math.max(-1, Math.min(1, z));
  }

  triggerVirtualAction(action: VirtualAction): void {
    if (!this.enabled) return;
    this.pressedThisFrame.add(action);
  }

  getSnapshot(): InputSnapshot {
    if (!this.enabled) {
      return {
        moveX: 0,
        moveZ: 0,
        dodgePressed: false,
        lightAttackPressed: false,
        heavyAttackPressed: false,
        haqiPressed: false,
        gumPressed: false,
        ultPressed: false,
        finisherPressed: false,
        menuPressed: false,
        confirmPressed: false,
        lightAttackHeld: false,
        heavyAttackHeld: false,
      };
    }

    let x = this.virtualAxisX;
    let z = this.virtualAxisZ;

    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) z -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) z += 1;

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }

    return {
      moveX: x,
      moveZ: z,
      dodgePressed: this.pressedThisFrame.has('dodge'),
      lightAttackPressed: this.pressedThisFrame.has('light'),
      heavyAttackPressed: this.pressedThisFrame.has('heavy'),
      haqiPressed: this.pressedThisFrame.has('haqi'),
      gumPressed: this.pressedThisFrame.has('gum'),
      ultPressed: this.pressedThisFrame.has('ult'),
      finisherPressed: this.pressedThisFrame.has('finisher'),
      menuPressed: this.pressedThisFrame.has('menu'),
      confirmPressed: this.pressedThisFrame.has('confirm'),
      lightAttackHeld: this.mouseLeftHeld || this.keysDown.has('KeyJ'),
      heavyAttackHeld: this.mouseRightHeld || this.keysDown.has('KeyK'),
    };
  }

  endFrame(): void {
    this.pressedThisFrame.clear();
  }

  private clearHeldState(): void {
    this.keysDown.clear();
    this.pressedThisFrame.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.virtualAxisX = 0;
    this.virtualAxisZ = 0;
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private isInteractiveUiTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('button, a, input, select, textarea, [data-interactive="true"]'));
  }
}
