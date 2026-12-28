/**
 * Experimental secondary neural model feasibility module:
 *   Model: Daanta/skytnt-midi-model-q4-onnx (base: SkyTNT/midi-model)
 *   License: Apache-2.0
 *   Training dataset: projectlosangeles/Los-Angeles-MIDI-Dataset
 *   Verified asset footprint: ~142.9 MB (onnx/model_base.onnx + onnx/model_token.onnx)
 *
 * IMPORTANT: Because 142.9 MB is unsuitable as a mandatory download for
 * mobile phones and inexpensive Android hardware, this module performs honest
 * capability & feasibility detection and NEVER auto-downloads weights.
 */

export interface ExperimentalModelFeasibility {
  modelId: string;
  modelRepo: string;
  license: string;
  dataset: string;
  sizeMB: number;
  hasWebGpu: boolean;
  hasWasm: boolean;
  estimatedMemoryGB: number | null;
  cpuCores: number;
  isMobile: boolean;
  recommended: boolean;
  statusLabel: string;
  explanation: string;
}

export const SKYTNT_MODEL_ID = 'skytnt-midi-model-q4-onnx';
export const SKYTNT_MODEL_REPO = 'https://huggingface.co/Daanta/skytnt-midi-model-q4-onnx';
export const SKYTNT_SIZE_MB = 142.9;

export function assessSkyTntFeasibility(): ExperimentalModelFeasibility {
  const hasWindow = typeof window !== 'undefined';
  const nav = hasWindow ? (navigator as Navigator & { gpu?: unknown; deviceMemory?: number }) : null;
  const hasWebGpu = Boolean(nav && 'gpu' in nav && nav.gpu);
  const hasWasm = typeof WebAssembly !== 'undefined';
  const estimatedMemoryGB = nav && typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const cpuCores = nav?.hardwareConcurrency || 4;
  const isMobile = Boolean(
    nav?.userAgent && /android|iphone|ipad|ipod|mobile/i.test(nav.userAgent),
  );

  const sufficientRam = estimatedMemoryGB === null ? !isMobile : estimatedMemoryGB >= 6;
  const recommended = hasWebGpu && sufficientRam && !isMobile;

  let statusLabel: string;
  let explanation: string;

  if (recommended) {
    statusLabel = 'Experimental pathway (opt-in required, 143 MB)';
    explanation =
      'Desktop WebGPU detected. Full SkyTNT Q4 ONNX runtime (~143 MB) is not bundled or auto-downloaded; Experimental mode currently runs Magenta ImprovRNN with expanded multi-candidate search and higher polyphonic exploration.';
  } else if (isMobile) {
    statusLabel = 'Not recommended on mobile (143 MB download)';
    explanation =
      'Inexpensive Android devices have tight RAM and thermal budgets for ~143 MB ONNX autoregressive models. Experimental mode safely runs Magenta ImprovRNN (5.4 MB) with expanded candidate exploration or Classic fallback.';
  } else {
    statusLabel = 'WASM-only device (opt-in experimental)';
    explanation =
      'WebGPU is unavailable on this browser. Experimental mode safely uses Magenta ImprovRNN (5.4 MB) with expanded neural candidate scoring instead of downloading the 143 MB ONNX weights.';
  }

  return {
    modelId: SKYTNT_MODEL_ID,
    modelRepo: SKYTNT_MODEL_REPO,
    license: 'Apache-2.0',
    dataset: 'projectlosangeles/Los-Angeles-MIDI-Dataset',
    sizeMB: SKYTNT_SIZE_MB,
    hasWebGpu,
    hasWasm,
    estimatedMemoryGB,
    cpuCores,
    isMobile,
    recommended,
    statusLabel,
    explanation,
  };
}
