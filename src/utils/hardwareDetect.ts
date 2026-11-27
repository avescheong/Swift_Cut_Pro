export interface HardwareCapabilities {
  cpuThreads: number;
  gpuRenderer: string;
  webCodecsAvailable: boolean;
  canvasAccelerated: boolean;
  recommendedWindowsEncoder: 'nvenc' | 'qsv' | 'amf' | 'auto-gpu';
}

export function detectHardwareCapabilities(): HardwareCapabilities {
  if (typeof window === 'undefined') {
    return {
      cpuThreads: 8,
      gpuRenderer: 'DirectX 12 Hardware Pipeline',
      webCodecsAvailable: false,
      canvasAccelerated: true,
      recommendedWindowsEncoder: 'auto-gpu',
    };
  }

  const cpuThreads = navigator.hardwareConcurrency || 4;
  const webCodecsAvailable = typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder !== 'undefined';

  let gpuRenderer = 'DirectX 12 / WebGL2 Hardware Surface';
  let recommendedWindowsEncoder: HardwareCapabilities['recommendedWindowsEncoder'] = 'auto-gpu';

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const rawRenderer = ext
        ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      if (rawRenderer) {
        gpuRenderer = rawRenderer.replace(/^ANGLE \(/, '').replace(/\)$/, '').slice(0, 64);
        const upper = rawRenderer.toUpperCase();
        if (upper.includes('NVIDIA') || upper.includes('RTX') || upper.includes('GTX')) {
          recommendedWindowsEncoder = 'nvenc';
        } else if (upper.includes('INTEL') || upper.includes('IRIS') || upper.includes('ARC')) {
          recommendedWindowsEncoder = 'qsv';
        } else if (upper.includes('AMD') || upper.includes('RADEON')) {
          recommendedWindowsEncoder = 'amf';
        }
      }
    }
  } catch {
    // Fallback cleanly if WebGL context probing is restricted
  }

  return {
    cpuThreads,
    gpuRenderer,
    webCodecsAvailable,
    canvasAccelerated: true,
    recommendedWindowsEncoder,
  };
}
