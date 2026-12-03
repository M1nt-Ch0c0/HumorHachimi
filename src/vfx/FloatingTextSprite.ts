import * as THREE from 'three';

export interface FloatingTextSpriteOptions {
  text: string;
  color?: number;
  scale?: number;
}

export interface FloatingTextSpriteHandle {
  sprite: THREE.Sprite;
  baseScaleX: number;
  baseScaleY: number;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture | null;
  dispose: () => void;
}

function hexNumberToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function lightenCssHex(hex: number, factor = 0.45): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  const lr = Math.min(255, Math.round(r + (255 - r) * factor));
  const lg = Math.min(255, Math.round(g + (255 - g) * factor));
  const lb = Math.min(255, Math.round(b + (255 - b) * factor));
  return `rgb(${lr}, ${lg}, ${lb})`;
}

/**
 * Creates a high-DPI canvas-textured billboard THREE.Sprite with bold CJK stroke styling
 * for hilarious meme callouts ("老吴!", "哈气!", "幽闭无敌!", "打滑!", "暴击 -48", "Huh?").
 * Safely degrades to a plain SpriteMaterial in headless/Node environments without DOM Canvas.
 */
export function createFloatingTextSprite(
  options: FloatingTextSpriteOptions,
): FloatingTextSpriteHandle {
  const text = (options.text || '哈气!').trim() || '哈气!';
  const colorHex = options.color ?? 0xffd24d;
  const scaleMul = Math.max(0.25, options.scale ?? 1);

  const charCount = Math.max(2, Array.from(text).length);
  const canvasWidth = Math.min(896, Math.max(448, charCount * 92 + 128));
  const canvasHeight = 192;

  let texture: THREE.CanvasTexture | null = null;

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }

    if (ctx) {
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);

      const fontSize = charCount > 7 ? 72 : 84;
      ctx.font = `900 ${fontSize}px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", "Hiragino Sans GB", Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2 + 4;
      const mainColor = hexNumberToCss(colorHex);
      const topColor = lightenCssHex(colorHex, 0.58);

      // Outer colorful glow
      ctx.save();
      ctx.shadowColor = mainColor;
      ctx.shadowBlur = 22;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#120a06';
      ctx.strokeText(text, cx, cy);
      ctx.restore();

      // Secondary crisp dark ink outline
      ctx.lineJoin = 'round';
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#140c08';
      ctx.strokeText(text, cx, cy);

      // Gradient fill
      const grad = ctx.createLinearGradient(0, cy - fontSize * 0.55, 0, cy + fontSize * 0.55);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, topColor);
      grad.addColorStop(0.75, mainColor);
      grad.addColorStop(1, mainColor);
      ctx.fillStyle = grad;
      ctx.fillText(text, cx, cy);

      // Subtle inner edge highlight
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.strokeText(text, cx, cy);

      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
    }
  }

  const material = new THREE.SpriteMaterial({
    map: texture,
    color: texture ? 0xffffff : colorHex,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 950;
  sprite.userData.floatingText = text;

  const aspect = canvasWidth / canvasHeight;
  const baseScaleY = 0.92 * scaleMul;
  const baseScaleX = baseScaleY * aspect;
  sprite.scale.set(baseScaleX, baseScaleY, 1);

  return {
    sprite,
    baseScaleX,
    baseScaleY,
    material,
    texture,
    dispose: () => {
      if (texture) {
        texture.dispose();
      }
      material.dispose();
    },
  };
}
