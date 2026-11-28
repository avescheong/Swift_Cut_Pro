import type {
  ClipTransition,
  MediaAsset,
  ProceduralSceneId,
  TimelineClip,
  Track,
} from '../types/editor';
import { clamp, evaluateTransitionProgress } from './timelineEngine';

/**
 * Renders a high-craft animated procedural cinema scene directly into a 2D canvas context.
 * All scenes scale cleanly to any canvas resolution (up to 4K UHD 3840x2160) with zero external URL dependencies.
 */
export function drawProceduralScene(
  ctx: CanvasRenderingContext2D,
  sceneId: ProceduralSceneId,
  w: number,
  h: number,
  localTime: number
): void {
  ctx.save();

  if (sceneId === 'alpine_aerial') {
    // Rich golden hour alpine sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    sky.addColorStop(0, '#101C30');
    sky.addColorStop(0.32, '#2B4160');
    sky.addColorStop(0.64, '#8A6F76');
    sky.addColorStop(0.86, '#D99B6E');
    sky.addColorStop(1, '#F2C591');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Warm horizon atmospheric glow
    const sunX = w * (0.74 - localTime * 0.006);
    const sunY = h * 0.42;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, w * 0.008, sunX, sunY, w * 0.42);
    sunGrad.addColorStop(0, 'rgba(255, 245, 224, 0.92)');
    sunGrad.addColorStop(0.22, 'rgba(248, 194, 134, 0.45)');
    sunGrad.addColorStop(0.6, 'rgba(217, 138, 92, 0.14)');
    sunGrad.addColorStop(1, 'rgba(217, 138, 92, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // Feathered high-altitude cirrus cloud wisps
    for (let i = 0; i < 6; i++) {
      const cx = ((w * (0.1 + i * 0.2) + localTime * (8 + i * 2.2)) % (w * 1.4)) - w * 0.2;
      const cy = h * (0.14 + (i % 3) * 0.065);
      const cw = w * (0.16 + (i % 2) * 0.08);
      const ch = h * 0.032;
      const cg = ctx.createRadialGradient(cx, cy, cw * 0.05, cx, cy, cw);
      cg.addColorStop(0, 'rgba(255, 226, 196, 0.28)');
      cg.addColorStop(0.6, 'rgba(240, 192, 160, 0.12)');
      cg.addColorStop(1, 'rgba(240, 192, 160, 0)');
      ctx.fillStyle = cg;
      ctx.fillRect(cx - cw, cy - ch * 2, cw * 2, ch * 4);
    }

    const pan = localTime * w * 0.01;

    // Helper for organic jagged ridge lines
    const drawRidgeLayer = (
      points: [number, number][],
      panScale: number,
      topColor: string,
      botColor: string,
      snowHighlight: boolean
    ) => {
      ctx.beginPath();
      ctx.moveTo(-w * 0.15, h);
      for (const [px, py] of points) {
        ctx.lineTo(px * w - pan * panScale, py * h);
      }
      ctx.lineTo(w * 1.15, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, h * 0.26, 0, h);
      grad.addColorStop(0, topColor);
      grad.addColorStop(1, botColor);
      ctx.fillStyle = grad;
      ctx.fill();

      if (snowHighlight) {
        for (let i = 1; i < points.length - 1; i++) {
          const [px, py] = points[i];
          const [, prevY] = points[i - 1];
          const [nx, ny] = points[i + 1];
          if (py < prevY && py < ny) {
            const x1 = px * w - pan * panScale;
            const y1 = py * h;
            const x2 = nx * w - pan * panScale;
            const y2 = ny * h;
            const faceGrad = ctx.createLinearGradient(x1, y1, x2, y2);
            faceGrad.addColorStop(0, 'rgba(255, 232, 206, 0.72)');
            faceGrad.addColorStop(0.65, 'rgba(232, 179, 146, 0.24)');
            faceGrad.addColorStop(1, 'rgba(30, 41, 59, 0)');
            ctx.fillStyle = faceGrad;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x1 + (x2 - x1) * 0.58, y1 + (y2 - y1) * 0.62);
            ctx.lineTo(x1 + (x2 - x1) * 0.22, y1 + h * 0.24);
            ctx.lineTo(x1 - w * 0.015, y1 + h * 0.09);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    };

    // Distant hazy horizon range
    drawRidgeLayer(
      [
        [-0.08, 0.58], [0.05, 0.48], [0.13, 0.42], [0.22, 0.5], [0.31, 0.37],
        [0.4, 0.46], [0.49, 0.34], [0.58, 0.44], [0.68, 0.38], [0.79, 0.46],
        [0.9, 0.36], [1.02, 0.44], [1.14, 0.54],
      ],
      0.22,
      '#6E7D95',
      '#394962',
      false
    );

    // Mid alpine sunlit granite ridge
    drawRidgeLayer(
      [
        [-0.08, 0.72], [0.06, 0.54], [0.15, 0.45], [0.23, 0.57], [0.34, 0.41],
        [0.44, 0.56], [0.55, 0.38], [0.64, 0.52], [0.75, 0.43], [0.86, 0.55],
        [0.97, 0.42], [1.12, 0.62],
      ],
      0.52,
      '#35465F',
      '#162030',
      true
    );

    // Atmospheric valley mist between mid & foreground
    const valleyMist = ctx.createLinearGradient(0, h * 0.56, 0, h * 0.85);
    valleyMist.addColorStop(0, 'rgba(218, 198, 186, 0)');
    valleyMist.addColorStop(0.5, 'rgba(214, 194, 184, 0.16)');
    valleyMist.addColorStop(1, 'rgba(13, 18, 28, 0)');
    ctx.fillStyle = valleyMist;
    ctx.fillRect(0, h * 0.56, w, h * 0.32);

    // Foreground dark silhouette ridge
    drawRidgeLayer(
      [
        [-0.05, 0.88], [0.1, 0.64], [0.21, 0.76], [0.33, 0.62], [0.46, 0.78],
        [0.62, 0.66], [0.78, 0.77], [0.94, 0.6], [1.12, 0.78],
      ],
      0.9,
      '#1B2434',
      '#090D14',
      true
    );
  } else if (sceneId === 'tokyo_rain') {
    // Twilight rainy alley sky & wet cobblestone plane
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0D1821');
    bg.addColorStop(0.48, '#1B2F3B');
    bg.addColorStop(0.53, '#0B1016');
    bg.addColorStop(1, '#101620');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const sway = Math.sin(localTime * 0.55) * w * 0.007;

    // Architectural facades left & right with subtle roof eaves & warm shoji windows
    ctx.fillStyle = '#0D131A';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.38 + sway, h * 0.18);
    ctx.lineTo(w * 0.38 + sway, h * 0.63);
    ctx.lineTo(0, h * 0.86);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(w * 0.62 + sway, h * 0.18);
    ctx.lineTo(w * 0.62 + sway, h * 0.63);
    ctx.lineTo(w, h * 0.86);
    ctx.closePath();
    ctx.fill();

    // Illuminated wooden storefront grid windows
    ctx.fillStyle = 'rgba(245, 175, 95, 0.24)';
    ctx.fillRect(w * 0.05 + sway * 0.3, h * 0.44, w * 0.14, h * 0.22);
    ctx.fillRect(w * 0.8 + sway * 0.3, h * 0.42, w * 0.14, h * 0.23);

    // Overhead power lines silhouetted against twilight sky
    ctx.strokeStyle = 'rgba(15, 23, 32, 0.65)';
    ctx.lineWidth = Math.max(1, w / 900);
    for (let p = 0; p < 3; p++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h * (0.08 + p * 0.05));
      ctx.quadraticCurveTo(w * 0.5 + sway, h * (0.18 + p * 0.045), w * 0.82, h * (0.06 + p * 0.05));
      ctx.stroke();
    }

    // Glowing vertical shop signs & hanging lanterns + realistic wet cobblestone specular streaks
    const lights = [
      { x: 0.22, y: 0.35, rw: 0.022, rh: 0.065, color: '#F59E0B', sign: false },
      { x: 0.31, y: 0.42, rw: 0.015, rh: 0.045, color: '#FB923C', sign: false },
      { x: 0.36, y: 0.27, rw: 0.014, rh: 0.08, color: '#EF4444', sign: true },
      { x: 0.77, y: 0.34, rw: 0.024, rh: 0.07, color: '#F59E0B', sign: false },
      { x: 0.67, y: 0.29, rw: 0.014, rh: 0.075, color: '#38BDF8', sign: true },
      { x: 0.68, y: 0.45, rw: 0.016, rh: 0.045, color: '#FB7185', sign: false },
      { x: 0.47, y: 0.51, rw: 0.01, rh: 0.022, color: '#38BDF8', sign: false },
      { x: 0.53, y: 0.52, rw: 0.009, rh: 0.02, color: '#FBBF24', sign: false },
    ];

    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      const flicker = 0.93 + Math.sin(localTime * 4.5 + i * 1.9) * 0.07;
      const lx = l.x * w + sway * 0.65;
      const ly = l.y * h;
      const rw = l.rw * w;
      const rh = l.rh * h;

      // Soft volumetric halo
      const halo = ctx.createRadialGradient(lx, ly, rw * 0.2, lx, ly, rw * 6.5);
      halo.addColorStop(0, `${l.color}70`);
      halo.addColorStop(0.5, `${l.color}20`);
      halo.addColorStop(1, `${l.color}00`);
      ctx.fillStyle = halo;
      ctx.fillRect(lx - rw * 7, ly - rw * 7, rw * 14, rw * 14);

      ctx.globalAlpha = flicker;
      ctx.fillStyle = l.color;
      if (l.sign) {
        ctx.fillRect(lx - rw * 0.5, ly - rh * 0.5, rw, rh);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(lx - rw * 0.2, ly - rh * 0.35, rw * 0.4, rh * 0.7);
      } else {
        ctx.beginPath();
        ctx.ellipse(lx, ly, rw * 0.72, rh * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        // Horizontal lantern ribs
        ctx.strokeStyle = 'rgba(40, 15, 5, 0.35)';
        ctx.lineWidth = Math.max(1, h / 540);
        for (let rib = -1; rib <= 1; rib++) {
          ctx.beginPath();
          ctx.moveTo(lx - rw * 0.65, ly + rib * rh * 0.2);
          ctx.lineTo(lx + rw * 0.65, ly + rib * rh * 0.2);
          ctx.stroke();
        }
      }

      // Wet cobblestone vertical reflection bands
      for (let r = 0; r < 9; r++) {
        const ry = h * (0.64 + r * 0.04);
        const stripW = rw * (0.9 + r * 0.32) * (0.85 + Math.sin(localTime * 3.8 + r + i) * 0.15);
        ctx.fillStyle = `${l.color}${Math.max(12, 46 - r * 4).toString(16).padStart(2, '0')}`;
        ctx.fillRect(lx - stripW * 0.5, ry, stripW, h * 0.011);
      }
      ctx.globalAlpha = 1;
    }

    // Animated diagonal rain streaks
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.26)';
    ctx.lineWidth = Math.max(1, w / 1000);
    ctx.beginPath();
    for (let i = 0; i < 85; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const rx = ((seed / 233280) * w + localTime * w * 0.07) % w;
      const ry = (((i * 197) % 1000) / 1000 * h + localTime * h * 1.4) % h;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - w * 0.007, ry + h * 0.048);
    }
    ctx.stroke();
  } else if (sceneId === 'coastal_highway') {
    // Sunset ocean sky
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.52);
    sky.addColorStop(0, '#1E293B');
    sky.addColorStop(0.55, '#8A5A44');
    sky.addColorStop(1, '#F2B872');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.52);

    // Setting sun on left horizon
    const sunGrad = ctx.createRadialGradient(w * 0.18, h * 0.48, w * 0.01, w * 0.18, h * 0.48, w * 0.35);
    sunGrad.addColorStop(0, 'rgba(255, 246, 224, 0.95)');
    sunGrad.addColorStop(0.4, 'rgba(245, 158, 11, 0.35)');
    sunGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h * 0.7);

    // Pacific Ocean plane
    const ocean = ctx.createLinearGradient(0, h * 0.5, 0, h);
    ocean.addColorStop(0, '#2B3E50');
    ocean.addColorStop(1, '#0F1B29');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, h * 0.5, w, h * 0.5);

    // Shimmering sunset water ripples & animated surf foam
    for (let i = 0; i < 18; i++) {
      const y = h * (0.52 + i * 0.024);
      const shimmerW = w * (0.04 + i * 0.014);
      const xOffset = Math.sin(localTime * 2.2 + i * 0.8) * w * 0.015;
      ctx.fillStyle = `rgba(253, 212, 158, ${0.32 - i * 0.014})`;
      ctx.fillRect(w * 0.16 - shimmerW * 0.4 + xOffset, y, shimmerW, Math.max(1.5, h * 0.004));
    }

    // Dramatic coastal cliffs on right
    const trackShift = Math.sin(localTime * 0.4) * w * 0.012;
    ctx.beginPath();
    ctx.moveTo(w * 0.48 + trackShift, h * 0.49);
    ctx.lineTo(w * 0.64 + trackShift, h * 0.31);
    ctx.lineTo(w, h * 0.16);
    ctx.lineTo(w, h);
    ctx.lineTo(w * 0.25 + trackShift, h);
    ctx.quadraticCurveTo(w * 0.38 + trackShift, h * 0.74, w * 0.48 + trackShift, h * 0.49);
    ctx.closePath();
    const cliffGrad = ctx.createLinearGradient(w * 0.4, h * 0.2, w, h);
    cliffGrad.addColorStop(0, '#5B4631');
    cliffGrad.addColorStop(0.55, '#2E2A25');
    cliffGrad.addColorStop(1, '#14171D');
    ctx.fillStyle = cliffGrad;
    ctx.fill();

    // Winding coastal highway ribbon
    ctx.strokeStyle = '#2B313B';
    ctx.lineWidth = w * 0.055;
    ctx.beginPath();
    ctx.moveTo(w * 0.36 + trackShift, h * 1.02);
    ctx.bezierCurveTo(
      w * 0.56 + trackShift,
      h * 0.76,
      w * 0.86 + trackShift,
      h * 0.72,
      w * 0.56 + trackShift,
      h * 0.52
    );
    ctx.stroke();

    // Center amber dashed lane divider
    ctx.strokeStyle = '#EAB308';
    ctx.lineWidth = Math.max(2, w * 0.003);
    ctx.setLineDash([w * 0.018, w * 0.016]);
    ctx.lineDashOffset = -localTime * w * 0.045;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // artisan_workshop: watchmaker brass gears & tungsten light
    const desk = ctx.createRadialGradient(w * 0.42, h * 0.38, w * 0.04, w * 0.5, h * 0.5, w * 0.78);
    desk.addColorStop(0, '#3C2A1A');
    desk.addColorStop(0.5, '#1D1510');
    desk.addColorStop(1, '#090A0D');
    ctx.fillStyle = desk;
    ctx.fillRect(0, 0, w, h);

    // Subtle brushed wood grain lines
    ctx.strokeStyle = 'rgba(255, 200, 140, 0.04)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const y = (i / 24) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + Math.sin(i) * h * 0.015);
      ctx.stroke();
    }

    // Draw interlocking rotating brass watch gears
    const drawGear = (
      cx: number,
      cy: number,
      outerR: number,
      teeth: number,
      angle: number,
      color: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(255, 232, 180, 0.45)';
      ctx.lineWidth = Math.max(1.5, w * 0.002);

      ctx.beginPath();
      const innerR = outerR * 0.84;
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
        const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
        const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
        ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
        ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
        ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner cutout
      ctx.fillStyle = '#14100C';
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.56, 0, Math.PI * 2);
      ctx.fill();

      // Spokes
      ctx.strokeStyle = color;
      ctx.lineWidth = outerR * 0.1;
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(sa) * outerR * 0.6, Math.sin(sa) * outerR * 0.6);
        ctx.stroke();
      }

      // Ruby jewel pivot
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawGear(w * 0.44, h * 0.54, h * 0.27, 20, localTime * 0.45, '#B78A3E');
    drawGear(w * 0.66, h * 0.42, h * 0.17, 14, -localTime * 0.64, '#C8A055');
    drawGear(w * 0.28, h * 0.36, h * 0.13, 12, -localTime * 0.75, '#9C7332');

    // Warm overhead lamp cone
    const lamp = ctx.createRadialGradient(w * 0.45, h * 0.18, w * 0.02, w * 0.45, h * 0.5, w * 0.52);
    lamp.addColorStop(0, 'rgba(255, 215, 150, 0.24)');
    lamp.addColorStop(1, 'rgba(255, 215, 150, 0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle cinema vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}

/**
 * Generates a crisp data URL thumbnail for a procedural scene so Media Bin & Timeline clips show live imagery immediately.
 */
const thumbnailCache = new Map<ProceduralSceneId, string>();

export function getProceduralThumbnail(sceneId: ProceduralSceneId): string {
  const cached = thumbnailCache.get(sceneId);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawProceduralScene(ctx, sceneId, 320, 180, 2.2);
  const url = canvas.toDataURL('image/jpeg', 0.84);
  thumbnailCache.set(sceneId, url);
  return url;
}

/**
 * Renders a Title overlay clip onto the target context.
 */
function drawTitleClip(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  w: number,
  h: number
): void {
  const cfg = clip.titleConfig;
  if (!cfg) return;

  ctx.save();
  const scaleFactor = w / 1920;
  const headSize = Math.max(16, Math.round(cfg.fontSize * scaleFactor));
  const subSize = Math.max(11, Math.round(headSize * 0.44));

  ctx.fillStyle = cfg.color || '#FFFFFF';
  ctx.textBaseline = 'middle';

  if (cfg.style === 'lower-third') {
    const padX = w * 0.06;
    const baseY = h * 0.8;
    const boxW = Math.min(w * 0.52, Math.max(w * 0.28, cfg.heading.length * headSize * 0.68));
    const boxH = headSize * 2.25;

    // Measured contrast scrim
    const scrim = ctx.createLinearGradient(padX - 18 * scaleFactor, baseY, padX + boxW, baseY);
    scrim.addColorStop(0, 'rgba(9, 12, 18, 0.78)');
    scrim.addColorStop(1, 'rgba(9, 12, 18, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(padX - 18 * scaleFactor, baseY - boxH * 0.5, boxW, boxH);

    // Subtle hairline top accent
    ctx.fillStyle = '#3B82F6';
    ctx.fillRect(padX, baseY - boxH * 0.38, 44 * scaleFactor, Math.max(2, 3 * scaleFactor));

    ctx.fillStyle = cfg.color;
    ctx.textAlign = 'left';
    ctx.font = `700 ${headSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(cfg.heading, padX, baseY - subSize * 0.35);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = `500 ${subSize}px "DM Sans", sans-serif`;
    ctx.fillText(cfg.subtitle, padX, baseY + headSize * 0.52);
  } else if (cfg.style === 'center-cinema') {
    ctx.fillStyle = 'rgba(7, 9, 14, 0.35)';
    ctx.fillRect(0, h * 0.36, w, h * 0.28);

    ctx.textAlign = 'center';
    ctx.fillStyle = cfg.color;
    ctx.font = `700 ${headSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(cfg.heading, w * 0.5, h * 0.48);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.84)';
    ctx.font = `500 ${subSize}px "DM Sans", sans-serif`;
    ctx.fillText(cfg.subtitle, w * 0.5, h * 0.56);
  } else if (cfg.style === 'chapter-marker') {
    const padX = w * 0.06;
    const baseY = h * 0.16;
    ctx.textAlign = 'left';
    ctx.fillStyle = cfg.color;
    ctx.font = `700 ${headSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(cfg.heading, padX, baseY);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(padX, baseY + headSize * 0.65, w * 0.22, Math.max(1, 2 * scaleFactor));

    ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
    ctx.font = `500 ${subSize}px "DM Sans", sans-serif`;
    ctx.fillText(cfg.subtitle, padX, baseY + headSize * 1.15);
  } else {
    // timecode-slate
    const padX = w * 0.05;
    const baseY = h * 0.1;
    ctx.fillStyle = 'rgba(9, 12, 18, 0.72)';
    ctx.fillRect(padX - 12 * scaleFactor, baseY - headSize * 0.7, w * 0.28, headSize * 2.1);

    ctx.textAlign = 'left';
    ctx.fillStyle = cfg.color;
    ctx.font = `600 ${headSize}px "JetBrains Mono", monospace`;
    ctx.fillText(cfg.heading, padX, baseY);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `400 ${subSize}px "JetBrains Mono", monospace`;
    ctx.fillText(cfg.subtitle, padX, baseY + headSize * 0.82);
  }

  ctx.restore();
}

export interface MediaElementCache {
  videos: Map<string, HTMLVideoElement>;
  images: Map<string, HTMLImageElement>;
}

/**
 * Draws a single clip onto a dedicated offscreen canvas or target context with transform & color grading.
 */
function drawClipContent(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  w: number,
  h: number,
  timelineTime: number,
  mediaCache: MediaElementCache,
  applyColorInCanvas: boolean
): void {
  const localTime = Math.max(0, clip.trimIn + (timelineTime - clip.start) * (clip.speed || 1));

  ctx.save();

  // In live ProgramMonitor, color grading runs in real-time via CSS filters on the canvas element.
  // During video export (applyColorInCanvas=true), bake all color corrections directly into pixels.
  if (applyColorInCanvas) {
    const b = 100 + clip.color.brightness;
    const c = 100 + clip.color.contrast;
    const s = 100 + clip.color.saturation;
    if (b !== 100 || c !== 100 || s !== 100) {
      ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
    }
  }

  // Apply transform centered
  const scale = (clip.transform.scale || 100) / 100;
  const tx = (clip.transform.posX / 1920) * w;
  const ty = (clip.transform.posY / 1080) * h;
  const rot = ((clip.transform.rotation || 0) * Math.PI) / 180;

  ctx.translate(w / 2 + tx, h / 2 + ty);
  if (rot !== 0) ctx.rotate(rot);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.translate(-w / 2, -h / 2);

  if (clip.kind === 'title') {
    drawTitleClip(ctx, clip, w, h);
  } else if (asset?.objectUrl && clip.kind === 'image') {
    const img = mediaCache.images.get(asset.id);
    if (img && img.complete && img.naturalWidth > 0) {
      // Aspect-fill draw
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const canvasAspect = w / h;
      let dw = w;
      let dh = h;
      let dx = 0;
      let dy = 0;
      if (imgAspect > canvasAspect) {
        dw = h * imgAspect;
        dx = (w - dw) / 2;
      } else {
        dh = w / imgAspect;
        dy = (h - dh) / 2;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
    }
  } else if (asset?.objectUrl && clip.kind === 'video') {
    const video = mediaCache.videos.get(asset.id);
    if (video && video.readyState >= 2) {
      const vidAspect = (video.videoWidth || 16) / (video.videoHeight || 9);
      const canvasAspect = w / h;
      let dw = w;
      let dh = h;
      let dx = 0;
      let dy = 0;
      if (vidAspect > canvasAspect) {
        dw = h * vidAspect;
        dx = (w - dw) / 2;
      } else {
        dh = w / vidAspect;
        dy = (h - dh) / 2;
      }
      ctx.drawImage(video, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = '#141923';
      ctx.fillRect(0, 0, w, h);
    }
  } else if (asset?.proceduralScene) {
    drawProceduralScene(ctx, asset.proceduralScene, w, h, localTime);
  } else {
    ctx.fillStyle = '#18202C';
    ctx.fillRect(0, 0, w, h);
  }

  // Bake advanced white balance & tone controls on export
  if (applyColorInCanvas && clip.kind !== 'title') {
    ctx.filter = 'none';
    const { temperature = 0, tint = 0, shadows = 0, highlights = 0 } = clip.color;
    if (temperature !== 0) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle =
        temperature > 0
          ? `rgba(255, 168, 76, ${Math.min(0.45, Math.abs(temperature) / 180)})`
          : `rgba(76, 162, 255, ${Math.min(0.45, Math.abs(temperature) / 180)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (tint !== 0) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle =
        tint > 0
          ? `rgba(232, 92, 210, ${Math.min(0.4, Math.abs(tint) / 200)})`
          : `rgba(82, 214, 130, ${Math.min(0.4, Math.abs(tint) / 200)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (shadows !== 0) {
      ctx.globalCompositeOperation = shadows > 0 ? 'lighten' : 'multiply';
      const amt = Math.min(0.35, Math.abs(shadows) / 240);
      ctx.fillStyle = shadows > 0 ? `rgba(110, 118, 132, ${amt})` : `rgba(10, 12, 18, ${amt})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (highlights !== 0) {
      ctx.globalCompositeOperation = highlights > 0 ? 'screen' : 'darken';
      const amt = Math.min(0.35, Math.abs(highlights) / 240);
      ctx.fillStyle = highlights > 0 ? `rgba(255, 252, 245, ${amt})` : `rgba(180, 184, 194, ${amt})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  ctx.restore();
}

/**
 * Applies a live mathematical transition effect when drawing the clip layer onto the main compositor canvas.
 */
function compositeLayerWithTransition(
  mainCtx: CanvasRenderingContext2D,
  layerCanvas: HTMLCanvasElement,
  w: number,
  h: number,
  opacity: number,
  transition: ClipTransition | undefined,
  phase: 'in' | 'out',
  rawProgress: number // 0 -> 1 for in, 1 -> 0 for out (visibility amount)
): void {
  const baseAlpha = clamp(opacity / 100, 0, 1);

  if (!transition || transition.type === 'none') {
    mainCtx.save();
    mainCtx.globalAlpha = baseAlpha;
    mainCtx.drawImage(layerCanvas, 0, 0, w, h);
    mainCtx.restore();
    return;
  }

  const eased = evaluateTransitionProgress(rawProgress, transition.easing);
  // Visibility factor: 0 at invisible edge, 1 at fully visible
  const vis = phase === 'in' ? eased : 1 - eased;
  const intensity = clamp(transition.intensity ?? 0.85, 0.1, 1);

  mainCtx.save();

  switch (transition.type) {
    case 'cross-dissolve': {
      mainCtx.globalAlpha = baseAlpha * vis;
      mainCtx.drawImage(layerCanvas, 0, 0, w, h);
      break;
    }

    case 'dip-to-black': {
      mainCtx.globalAlpha = baseAlpha;
      mainCtx.drawImage(layerCanvas, 0, 0, w, h);
      const darkness = (1 - vis) * intensity;
      mainCtx.fillStyle = `rgba(0, 0, 0, ${clamp(darkness, 0, 1)})`;
      mainCtx.fillRect(0, 0, w, h);
      break;
    }

    case 'directional-wipe': {
      const rad = ((transition.angle || 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const diag = Math.hypot(w, h);
      const offset = (vis - 0.5) * diag * 1.15;

      mainCtx.beginPath();
      mainCtx.translate(w / 2, h / 2);
      mainCtx.rotate(rad);
      const clipX = -diag / 2;
      const clipW = diag * vis;
      mainCtx.rect(clipX, -diag / 2, clipW, diag);
      mainCtx.rotate(-rad);
      mainCtx.translate(-w / 2, -h / 2);
      mainCtx.clip();

      mainCtx.globalAlpha = baseAlpha;
      mainCtx.drawImage(layerCanvas, 0, 0, w, h);

      // Soft feathered edge line indicator
      if (transition.softness > 0.05 && vis > 0.02 && vis < 0.98) {
        const edgeGrad = mainCtx.createLinearGradient(
          w / 2 + cos * offset - cos * 30 * transition.softness,
          h / 2 + sin * offset - sin * 30 * transition.softness,
          w / 2 + cos * offset + cos * 30 * transition.softness,
          h / 2 + sin * offset + sin * 30 * transition.softness
        );
        edgeGrad.addColorStop(0, 'rgba(255,255,255,0)');
        edgeGrad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
        edgeGrad.addColorStop(1, 'rgba(255,255,255,0)');
        mainCtx.fillStyle = edgeGrad;
        mainCtx.fillRect(0, 0, w, h);
      }
      break;
    }

    case 'radial-iris': {
      const maxR = Math.hypot(w / 2, h / 2) * 1.05;
      const r = Math.max(1, maxR * vis);
      mainCtx.beginPath();
      mainCtx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      mainCtx.clip();
      mainCtx.globalAlpha = baseAlpha;
      mainCtx.drawImage(layerCanvas, 0, 0, w, h);
      break;
    }

    case 'zoom-push': {
      const zoomFactor = 1 + (1 - vis) * 0.45 * intensity;
      mainCtx.globalAlpha = baseAlpha * clamp(vis * 1.25, 0, 1);
      mainCtx.translate(w / 2, h / 2);
      mainCtx.scale(zoomFactor, zoomFactor);
      mainCtx.drawImage(layerCanvas, -w / 2, -h / 2, w, h);
      break;
    }

    case 'slide-over': {
      const rad = ((transition.angle || 0) * Math.PI) / 180;
      const shift = (1 - vis) * w;
      const dx = Math.cos(rad) * shift * (phase === 'in' ? 1 : -1);
      const dy = Math.sin(rad) * shift * (phase === 'in' ? 1 : -1);
      mainCtx.globalAlpha = baseAlpha;
      mainCtx.drawImage(layerCanvas, dx, dy, w, h);
      break;
    }

    case 'film-burn': {
      mainCtx.globalAlpha = baseAlpha * clamp(vis * 1.35, 0, 1);
      mainCtx.drawImage(layerCanvas, 0, 0, w, h);
      const flareStrength = Math.sin(vis * Math.PI) * intensity;
      const burnGrad = mainCtx.createRadialGradient(
        w * (0.3 + vis * 0.4),
        h * 0.45,
        w * 0.05,
        w * 0.5,
        h * 0.5,
        w * 0.75
      );
      burnGrad.addColorStop(0, `rgba(255, 215, 130, ${flareStrength * 0.85})`);
      burnGrad.addColorStop(0.5, `rgba(234, 88, 12, ${flareStrength * 0.55})`);
      burnGrad.addColorStop(1, 'rgba(124, 45, 18, 0)');
      mainCtx.globalCompositeOperation = 'screen';
      mainCtx.fillStyle = burnGrad;
      mainCtx.fillRect(0, 0, w, h);
      break;
    }

    case 'glitch-rgb': {
      const jitter = (1 - vis) * intensity;
      const shiftX = Math.sin(rawProgress * 37) * w * 0.035 * jitter;
      mainCtx.globalAlpha = baseAlpha * clamp(vis * 1.2, 0, 1);
      mainCtx.drawImage(layerCanvas, shiftX, 0, w, h);

      // Slice displacement bars
      const bands = 6;
      for (let i = 0; i < bands; i++) {
        const sy = (i / bands) * h;
        const sh = h / bands;
        const bandShift = Math.cos(rawProgress * 51 + i * 3.1) * w * 0.06 * jitter;
        mainCtx.drawImage(layerCanvas, 0, sy, w, sh, bandShift, sy, w, sh);
      }
      // Subtle cyan/amber split tint
      mainCtx.globalCompositeOperation = 'screen';
      mainCtx.fillStyle = `rgba(59, 130, 246, ${jitter * 0.28})`;
      mainCtx.fillRect(shiftX * 1.4, 0, w, h);
      break;
    }
  }

  mainCtx.restore();
}

let sharedLayerCanvas: HTMLCanvasElement | null = null;

function getLayerCanvas(w: number, h: number): HTMLCanvasElement {
  if (!sharedLayerCanvas) {
    sharedLayerCanvas = document.createElement('canvas');
  }
  if (sharedLayerCanvas.width !== w || sharedLayerCanvas.height !== h) {
    sharedLayerCanvas.width = w;
    sharedLayerCanvas.height = h;
  }
  return sharedLayerCanvas;
}

/**
 * Composites all visible video/title tracks at the given timelineTime onto ctx.
 */
export function renderCompositeFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timelineTime: number;
  tracks: Track[];
  clips: TimelineClip[];
  assets: MediaAsset[];
  mediaCache: MediaElementCache;
  showSafeMargins?: boolean;
  applyColorInCanvas?: boolean;
}): { activeTransitionLabel: string | null } {
  const {
    ctx,
    width: w,
    height: h,
    timelineTime,
    tracks,
    clips,
    assets,
    mediaCache,
    showSafeMargins = false,
    applyColorInCanvas = false,
  } = params;

  ctx.save();
  ctx.fillStyle = '#07090D';
  ctx.fillRect(0, 0, w, h);

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const videoTracks = tracks.filter((t) => t.kind === 'video');
  const anySolo = videoTracks.some((t) => t.solo);

  // Render bottom-to-top: tracks array is ordered V3, V2, V1 -> reverse so V1 draws first, V3 on top
  const orderedTracks = [...videoTracks].reverse();
  let activeTransitionLabel: string | null = null;

  const layerCanvas = getLayerCanvas(w, h);
  const layerCtx = layerCanvas.getContext('2d');

  for (const track of orderedTracks) {
    if (!track.visible) continue;
    if (anySolo && !track.solo) continue;

    const trackClips = clips.filter(
      (c) => c.trackId === track.id && timelineTime >= c.start && timelineTime <= c.start + c.duration
    );

    for (const clip of trackClips) {
      if (!layerCtx) continue;
      layerCtx.clearRect(0, 0, w, h);

      const asset = assetMap.get(clip.assetId);
      drawClipContent(layerCtx, clip, asset, w, h, timelineTime, mediaCache, applyColorInCanvas);

      const elapsed = timelineTime - clip.start;
      const remaining = clip.start + clip.duration - timelineTime;

      let appliedTransition: ClipTransition | undefined;
      let phase: 'in' | 'out' = 'in';
      let rawProgress = 1;

      if (
        clip.transitionIn &&
        clip.transitionIn.type !== 'none' &&
        clip.transitionIn.duration > 0 &&
        elapsed < clip.transitionIn.duration
      ) {
        appliedTransition = clip.transitionIn;
        phase = 'in';
        rawProgress = clamp(elapsed / clip.transitionIn.duration, 0, 1);
        activeTransitionLabel = `${clip.transitionIn.type.replace(/-/g, ' ')} (In)`;
      } else if (
        clip.transitionOut &&
        clip.transitionOut.type !== 'none' &&
        clip.transitionOut.duration > 0 &&
        remaining < clip.transitionOut.duration
      ) {
        appliedTransition = clip.transitionOut;
        phase = 'out';
        rawProgress = clamp(1 - remaining / clip.transitionOut.duration, 0, 1);
        activeTransitionLabel = `${clip.transitionOut.type.replace(/-/g, ' ')} (Out)`;
      }

      compositeLayerWithTransition(
        ctx,
        layerCanvas,
        w,
        h,
        clip.transform.opacity,
        appliedTransition,
        phase,
        rawProgress
      );
    }
  }

  // Optional Broadcast Safe Action / Title Guides
  if (showSafeMargins) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.lineWidth = Math.max(1, w / 1200);
    ctx.setLineDash([6, 6]);
    // Action safe (90%)
    ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
    // Title safe (80%)
    ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    ctx.setLineDash([]);
    // Center crosshair
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 12, h * 0.5);
    ctx.lineTo(w * 0.5 + 12, h * 0.5);
    ctx.moveTo(w * 0.5, h * 0.5 - 12);
    ctx.lineTo(w * 0.5, h * 0.5 + 12);
    ctx.stroke();
  }

  ctx.restore();
  return { activeTransitionLabel };
}
