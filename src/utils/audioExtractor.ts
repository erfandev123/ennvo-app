export function isVideoFile(file: { type?: string; name?: string } | null | undefined): boolean {
  if (!file) return false;
  if (file.type && file.type.toLowerCase().startsWith('video/')) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return ['mp4', 'mov', 'webm', 'mkv', 'm4v', '3gp', 'avi'].includes(ext);
}

export function isAudioFile(file: { type?: string; name?: string } | null | undefined): boolean {
  if (!file) return false;
  if (file.type && file.type.toLowerCase().startsWith('audio/')) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus', 'weba'].includes(ext);
}

export function cleanMediaTitle(filename: string, fallback = 'Untitled Track'): string {
  const base = String(filename || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base || fallback;
}

/**
 * Downsamples channel data cleanly via linear interpolation to keep extracted
 * song WAV files compact and fast to upload.
 */
export function downsampleAudioChannels(
  channels: Float32Array[],
  sourceRate: number,
  targetRate: number = 22050
): { channels: Float32Array[]; sampleRate: number } {
  const safeChannels = channels.length > 0 ? channels : [new Float32Array(0)];
  if (!Number.isFinite(sourceRate) || sourceRate <= 0) {
    return { channels: safeChannels, sampleRate: targetRate };
  }
  if (sourceRate <= targetRate || safeChannels[0].length === 0) {
    return { channels: safeChannels, sampleRate: Math.round(sourceRate) };
  }

  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.floor(safeChannels[0].length / ratio));
  const outChannels = safeChannels.map((src) => {
    const out = new Float32Array(outLength);
    for (let i = 0; i < outLength; i += 1) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = src[idx] ?? 0;
      const s1 = src[Math.min(idx + 1, src.length - 1)] ?? s0;
      out[i] = s0 + (s1 - s0) * frac;
    }
    return out;
  });

  return { channels: outChannels, sampleRate: Math.round(targetRate) };
}

/**
 * Encodes normalized float PCM channels [-1, 1] into a standard 16-bit PCM RIFF/WAV byte array.
 */
export function encodeWavFromPcm(channelSamples: Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, channelSamples.length));
  const usedChannels = channelSamples.slice(0, numChannels);
  const frameCount = usedChannels[0]?.length || 0;
  const safeRate = Math.max(8000, Math.round(Number.isFinite(sampleRate) ? sampleRate : 22050));
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = safeRate * blockAlign;
  const dataSize = frameCount * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM (1)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = usedChannels[ch][i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

async function captureVideoCoverFrame(file: File): Promise<{ file: File | null; previewUrl: string | null }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { file: null, previewUrl: null };
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const objUrl = URL.createObjectURL(file);
    let settled = false;
    const cleanup = (res: { file: File | null; previewUrl: string | null }) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objUrl);
      resolve(res);
    };

    const timer = window.setTimeout(() => cleanup({ file: null, previewUrl: null }), 4500);

    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.6, Math.max(0, (video.duration || 1) * 0.15));
      } catch {
        window.clearTimeout(timer);
        cleanup({ file: null, previewUrl: null });
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.min(720, video.videoWidth || 720);
        const h = Math.round((w * (video.videoHeight || 720)) / Math.max(1, video.videoWidth || 720));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup({ file: null, previewUrl: null });
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              cleanup({ file: null, previewUrl: null });
              return;
            }
            const coverFile = new File([blob], `${cleanMediaTitle(file.name, 'cover')}-cover.jpg`, {
              type: 'image/jpeg',
            });
            cleanup({ file: coverFile, previewUrl: URL.createObjectURL(blob) });
          },
          'image/jpeg',
          0.86
        );
      } catch {
        cleanup({ file: null, previewUrl: null });
      }
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup({ file: null, previewUrl: null });
    };

    video.src = objUrl;
  });
}

/**
 * Extracts the audio stream from a browser-supported video file (MP4, MOV, WebM)
 * into a crisp, fast-uploading 16-bit WAV audio file, plus a cover poster frame.
 */
export async function extractAudioFromVideoFile(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  audioFile: File;
  duration: number;
  coverFile: File | null;
  coverPreviewUrl: string | null;
}> {
  if (typeof window === 'undefined') {
    throw new Error('Video audio extraction requires a browser environment.');
  }
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Your browser does not support in-browser audio extraction.');
  }

  onProgress?.(15);
  const buffer = await file.arrayBuffer();
  onProgress?.(35);

  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(buffer.slice(0));
  } catch {
    throw new Error('No playable audio track found inside this video.');
  } finally {
    ctx.close().catch(() => {});
  }

  onProgress?.(60);
  // Mix or keep up to mono at 22050Hz if long (>45s) or stereo at 24000Hz so output stays lightweight & fast
  const rawChannels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, decoded.numberOfChannels); c += 1) {
    rawChannels.push(decoded.getChannelData(c));
  }
  // Mono blend keeps song WAV ~50% smaller while sounding crystal clear on web & mobile
  let mono: Float32Array;
  if (rawChannels.length === 2) {
    mono = new Float32Array(rawChannels[0].length);
    for (let i = 0; i < mono.length; i += 1) {
      mono[i] = (rawChannels[0][i] + rawChannels[1][i]) * 0.5;
    }
  } else {
    mono = rawChannels[0] || new Float32Array(0);
  }

  const { channels, sampleRate } = downsampleAudioChannels([mono], decoded.sampleRate, 24000);
  onProgress?.(78);
  const wavBytes = encodeWavFromPcm(channels, sampleRate);
  const wavBlob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  const baseName = cleanMediaTitle(file.name, 'Extracted Audio').replace(/\s+/g, '_');
  const audioFile = new File([wavBlob], `${baseName}.wav`, { type: 'audio/wav' });

  onProgress?.(90);
  const cover = await captureVideoCoverFrame(file);
  onProgress?.(100);

  return {
    audioFile,
    duration: Math.max(1, Math.round(decoded.duration || 1)),
    coverFile: cover.file,
    coverPreviewUrl: cover.previewUrl,
  };
}
