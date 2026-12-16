import * as THREE from 'three';
import { RomanticPhrase } from '../data/phrases';

export interface AtlasEntry {
  uOffset: number;
  vOffset: number;
  uScale: number;
  vScale: number;
  aspect: number; // width / height ratio of rendered phrase quad
}

export interface TextAtlasResult {
  texture: THREE.CanvasTexture;
  entries: AtlasEntry[];
}

const UNICODE_FONT_STACK =
  '"Quicksand", "Noto Sans", "Segoe UI", "Apple SD Gothic Neo", "Hiragino Sans", "PingFang SC", "Malgun Gothic", "Geeza Pro", "Kohinoor Devanagari", "Noto Sans Arabic", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Thai", "Noto Sans Georgian", "Noto Sans Armenian", system-ui, sans-serif';

export function createTextAtlas(
  phrases: RomanticPhrase[],
  maxTextureSize = 4096,
  maxAnisotropy = 4
): TextAtlasResult {
  const cols = 8;
  const rows = Math.ceil(phrases.length / cols); // 15 rows for 120 phrases

  const width = maxTextureSize >= 4096 ? 4096 : 2048;
  const height = 2048;
  const cellW = width / cols; // 512 on 4096w, 256 on 2048w
  const cellH = height / rows; // ~136.5

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for text atlas.');
  }

  ctx.clearRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const entries: AtlasEntry[] = [];
  const scaleFactor = width / 4096;
  const maxFontSize = Math.round(52 * scaleFactor);
  const minFontSize = Math.round(20 * scaleFactor);
  const horizontalPad = Math.round(26 * scaleFactor);
  const usableW = cellW - horizontalPad * 2;

  for (let i = 0; i < phrases.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);

    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.5;
    const text = phrases[i].phrase;

    // Fit font size cleanly inside cell width
    let fontSize = maxFontSize;
    ctx.font = `600 ${fontSize}px ${UNICODE_FONT_STACK}`;
    let measuredWidth = ctx.measureText(text).width;

    if (measuredWidth > usableW) {
      fontSize = Math.max(minFontSize, Math.floor((fontSize * usableW) / measuredWidth));
      ctx.font = `600 ${fontSize}px ${UNICODE_FONT_STACK}`;
      measuredWidth = ctx.measureText(text).width;
    }

    // Clip to cell to guarantee zero bleed into neighboring cells
    ctx.save();
    ctx.beginPath();
    ctx.rect(col * cellW + 2, row * cellH + 2, cellW - 4, cellH - 4);
    ctx.clip();

    // Soft luminous halo so text glows crisply when tinted in shader
    ctx.shadowColor = 'rgba(255, 255, 255, 0.72)';
    ctx.shadowBlur = Math.max(4, Math.round(8 * scaleFactor));
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, cy, usableW);

    // Second crisp core pass for razor-sharp Unicode strokes
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, cy, usableW);

    ctx.restore();

    // Three.js CanvasTexture defaults to flipY = true:
    // Canvas row=0 (top) corresponds to v near 1.0, row=rows-1 corresponds to v near 0.0
    const uOffset = col / cols;
    const vOffset = 1.0 - (row + 1) / rows;
    const uScale = 1.0 / cols;
    const vScale = 1.0 / rows;

    // Quad aspect matches the cell aspect so letters are never stretched or squashed
    const cellAspect = cellW / cellH;

    entries.push({
      uOffset,
      vOffset,
      uScale,
      vScale,
      aspect: cellAspect,
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;

  return { texture, entries };
}
