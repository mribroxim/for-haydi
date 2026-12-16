import * as THREE from 'three';

export interface RoseParticle {
  phraseId: number;
  group: 0 | 1; // 0 = petal, 1 = stem/sepal/leaf
  layer: number; // 0..1 normalized layer or stem progression
  scatterPos: THREE.Vector3;
  budPos: THREE.Vector3;
  budQuat: THREE.Quaternion;
  bloomPos: THREE.Vector3;
  bloomQuat: THREE.Quaternion;
  scaleX: number;
  scaleY: number;
  color: THREE.Color;
  swirlAngle: number;
  phase: number;
  isShowcaseCandidate: boolean;
}

export interface RoseLayoutData {
  particles: RoseParticle[];
  totalCount: number;
  petalCount: number;
  stemCount: number;
  bestInstanceByPhrase: Map<number, number>;
}

// Deterministic seeded PRNG so the rose sculpture is always balanced & lush
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GOLDEN_ANGLE = 2.399963229728653; // ~137.508 degrees

// Palette helpers
const COL_DEEP_CRIMSON = new THREE.Color('#c8154c');
const COL_VELVET_ROSE = new THREE.Color('#e62e6b');
const COL_ROSE_PINK = new THREE.Color('#fb6090');
const COL_WARM_CORAL = new THREE.Color('#ff857c');
const COL_SOFT_BLUSH = new THREE.Color('#ffc4d8');
const COL_PEARL_BLUSH = new THREE.Color('#ffe5ef');

const COL_DEEP_EMERALD = new THREE.Color('#14996e');
const COL_PASTEL_EMERALD = new THREE.Color('#34d399');
const COL_MINT_GLOW = new THREE.Color('#7ff0c6');
const COL_SOFT_MINT = new THREE.Color('#b6fce0');

/**
 * Computes a point and tangent-aligned quaternion on a single sculpted rose petal.
 * u in [-1, 1] (across petal width), v in [0, 1] (base to outer tip).
 */
function evaluatePetalPoint(
  u: number,
  v: number,
  petalIndex: number,
  totalPetals: number,
  openAmount: number, // 0 = tight bud, 1 = full bloom
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion
) {
  const layer = petalIndex / Math.max(1, totalPetals - 1); // 0 inner -> 1 outer
  const azimuth = petalIndex * GOLDEN_ANGLE;

  // Petal dimensions grow progressively from inner core to lush outer skirt
  const petalLength = THREE.MathUtils.lerp(1.45, 3.05, Math.pow(layer, 0.78));
  const maxHalfWidth = THREE.MathUtils.lerp(0.62, 1.52, Math.pow(layer, 0.72));

  // Organic heart-spoon petal silhouette (tapered base, broad upper belly, soft notch at tip)
  const widthEnvelope =
    Math.sin(Math.pow(v, 0.68) * Math.PI) * (0.88 + 0.16 * Math.sin(v * Math.PI));
  const localWidth = u * maxHalfWidth * Math.max(0.08, widthEnvelope);

  // Subtle top lip heart-dip and organic petal ruffle
  const lipDip = v > 0.78 ? -0.14 * Math.pow((v - 0.78) / 0.22, 2) * (1 - u * u) : 0;
  const ruffle =
    Math.sin(u * Math.PI * 1.5 + petalIndex * 1.7) * 0.06 * Math.pow(v, 1.5) * openAmount;

  // Opening tilt angle: closed bud hugs tightly upright; bloom opens layer-by-layer
  const budTilt = THREE.MathUtils.lerp(0.11, 0.36, layer);
  const bloomTilt = THREE.MathUtils.lerp(0.24, 1.46, Math.pow(layer, 0.88));
  const tilt = THREE.MathUtils.lerp(budTilt, bloomTilt, openAmount);

  // Base attachment ring radius (inner petals near center, outer petals spiral outward)
  const budBaseR = THREE.MathUtils.lerp(0.08, 0.56, layer);
  const bloomBaseR = THREE.MathUtils.lerp(0.12, 0.92, layer);
  const baseR = THREE.MathUtils.lerp(budBaseR, bloomBaseR, openAmount);

  // Base vertical offset (inner petals slightly higher to form the plush heart)
  const baseY = THREE.MathUtils.lerp(0.32, -0.34, Math.pow(layer, 0.95));

  // Local radial & vertical profile along the petal curve
  const s = v * petalLength;
  // Cupping wraps around the rose axis (concave inward along u)
  const cupDepth =
    (1 - u * u) * THREE.MathUtils.lerp(0.36, 0.64, layer) * Math.sin(v * Math.PI * 0.92);
  // Outer lip gently curls outward/back as the petal blooms
  const tipCurl =
    Math.pow(Math.max(0, v - 0.45) / 0.55, 2.2) *
    THREE.MathUtils.lerp(0.05, 0.68, openAmount) *
    (0.35 + 0.65 * layer);

  // Forward arc along petal
  const rLocal = baseR + Math.sin(tilt) * s + tipCurl - cupDepth * 0.42 + ruffle;
  const yLocal =
    baseY +
    Math.cos(tilt) * s +
    lipDip -
    tipCurl * 0.48 * Math.sin(tilt) +
    Math.sin(v * Math.PI) * 0.14;

  // Wrap horizontal width along a curved arc around the rose center so petals cradle smoothly
  const wrapRadius = Math.max(0.45, rLocal + 0.35);
  const dTheta = localWidth / wrapRadius;
  const theta = azimuth + dTheta;

  // Final radial position with slight spiral overlap
  const spiralPush = Math.abs(u) * 0.08 * (1 - openAmount * 0.4);
  const finalR = Math.max(0.05, rLocal + spiralPush);

  outPos.set(Math.cos(theta) * finalR, yLocal, Math.sin(theta) * finalR);

  // Compute readable tangent orientation via finite differences along u (horizontal) and v (vertical)
  const eps = 0.015;
  const u2 = Math.min(1, u + eps);
  const v2 = Math.min(1, v + eps);

  // Tangent along u (text reads left-to-right across the petal)
  const dThetaU = (u2 * maxHalfWidth * Math.max(0.08, widthEnvelope)) / wrapRadius;
  const thetaU = azimuth + dThetaU;
  const xAxis = new THREE.Vector3(
    Math.cos(thetaU) * finalR - outPos.x,
    0,
    Math.sin(thetaU) * finalR - outPos.z
  );
  if (xAxis.lengthSq() < 1e-6) {
    xAxis.set(-Math.sin(theta), 0, Math.cos(theta));
  } else {
    xAxis.normalize();
  }

  // Approximate tangent along v (upward along the petal)
  const sV = v2 * petalLength;
  const tipCurlV =
    Math.pow(Math.max(0, v2 - 0.45) / 0.55, 2.2) *
    THREE.MathUtils.lerp(0.05, 0.68, openAmount) *
    (0.35 + 0.65 * layer);
  const rV = baseR + Math.sin(tilt) * sV + tipCurlV - cupDepth * 0.42 + ruffle;
  const yV =
    baseY +
    Math.cos(tilt) * sV +
    lipDip -
    tipCurlV * 0.48 * Math.sin(tilt) +
    Math.sin(v2 * Math.PI) * 0.14;

  const yAxis = new THREE.Vector3(
    Math.cos(theta) * rV - outPos.x,
    yV - outPos.y,
    Math.sin(theta) * rV - outPos.z
  );
  if (yAxis.lengthSq() < 1e-6) {
    yAxis.set(0, 1, 0);
  } else {
    yAxis.normalize();
  }

  // Outward normal zAxis = xAxis x yAxis, ensure it faces away from center (radial outward)
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const radialOut = new THREE.Vector3(Math.cos(theta), 0.15, Math.sin(theta)).normalize();
  if (zAxis.dot(radialOut) < 0) {
    xAxis.negate();
    zAxis.negate();
  }
  // Re-orthogonalize yAxis so basis is strictly right-handed
  yAxis.crossVectors(zAxis, xAxis).normalize();

  const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  outQuat.setFromRotationMatrix(rotMat);
}

export function buildRoseLayout(phraseCount: number, cellAspect: number): RoseLayoutData {
  const rand = mulberry32(20260514);
  const particles: RoseParticle[] = [];

  // 1. PETALS (~3,660 particles across 28 sculpted phyllotaxis petals)
  const totalPetals = 28;
  let phraseCursor = 0;

  // Offset the whole rose slightly upward so stem + bloom center majestically in the viewport
  const ROSE_Y_OFFSET = 1.45;

  for (let p = 0; p < totalPetals; p++) {
    const layer = p / (totalPetals - 1);
    // More words on larger outer petals, tightly packed on inner petals
    const rowsOnPetal = Math.round(THREE.MathUtils.lerp(7, 13, layer));
    const colsOnPetal = Math.round(THREE.MathUtils.lerp(6, 13, layer));

    for (let r = 0; r < rowsOnPetal; r++) {
      const vBase = (r + 0.5) / rowsOnPetal;
      // Gently bias slightly more density toward upper half of petal for luminous silhouette
      const v = THREE.MathUtils.clamp(
        Math.pow(vBase, 0.88) + (rand() - 0.5) * 0.035,
        0.08,
        0.97
      );

      // Fewer columns near narrow petal base
      const rowWidthFactor = Math.sin(Math.pow(v, 0.68) * Math.PI);
      const effectiveCols = Math.max(2, Math.round(colsOnPetal * (0.38 + 0.62 * rowWidthFactor)));

      for (let c = 0; c < effectiveCols; c++) {
        const uNorm = effectiveCols === 1 ? 0 : (c / (effectiveCols - 1)) * 2 - 1;
        const u = THREE.MathUtils.clamp(uNorm * 0.92 + (rand() - 0.5) * 0.08, -0.96, 0.96);

        const budPos = new THREE.Vector3();
        const budQuat = new THREE.Quaternion();
        evaluatePetalPoint(u, v, p, totalPetals, 0.0, budPos, budQuat);
        budPos.y += ROSE_Y_OFFSET;

        const bloomPos = new THREE.Vector3();
        const bloomQuat = new THREE.Quaternion();
        evaluatePetalPoint(u, v, p, totalPetals, 1.0, bloomPos, bloomQuat);
        bloomPos.y += ROSE_Y_OFFSET;

        // Swirled cosmic scatter position in 3D space for Phase 1 entrance
        const scatterRadius = 8.5 + rand() * 11.5;
        const scatterTheta = rand() * Math.PI * 2;
        const scatterPhi = Math.acos(2 * rand() - 1);
        const scatterPos = new THREE.Vector3(
          scatterRadius * Math.sin(scatterPhi) * Math.cos(scatterTheta),
          scatterRadius * Math.cos(scatterPhi) * 0.72 + ROSE_Y_OFFSET,
          scatterRadius * Math.sin(scatterPhi) * Math.sin(scatterTheta)
        );

        // Rich rose color gradient: deep velvet crimson core -> rose pink -> warm coral -> glowing blush tips
        const color = new THREE.Color();
        const tipMix = Math.pow(v, 1.35);
        if (layer < 0.35) {
          color.copy(COL_DEEP_CRIMSON).lerp(COL_VELVET_ROSE, tipMix * 0.85);
          if (v > 0.75) {
            color.lerp(COL_ROSE_PINK, (v - 0.75) * 2.0);
          }
        } else if (layer < 0.72) {
          color.copy(COL_VELVET_ROSE).lerp(COL_ROSE_PINK, 0.4 + tipMix * 0.5);
          color.lerp(COL_WARM_CORAL, (rand() * 0.35 + tipMix * 0.25) * 0.7);
          if (v > 0.82) {
            color.lerp(COL_SOFT_BLUSH, (v - 0.82) * 3.0);
          }
        } else {
          color.copy(COL_ROSE_PINK).lerp(COL_SOFT_BLUSH, 0.22 + tipMix * 0.62);
          if (rand() > 0.55) {
            color.lerp(COL_WARM_CORAL, 0.28);
          }
          if (v > 0.86) {
            color.lerp(COL_PEARL_BLUSH, (v - 0.86) * 4.5);
          }
        }

        // Slight individual hue/lightness sparkle variation
        color.offsetHSL((rand() - 0.5) * 0.025, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.06);

        // Quad dimensions: crisp, readable, scaled harmoniously by petal layer
        const quadH = THREE.MathUtils.lerp(0.115, 0.165, layer) * (0.9 + rand() * 0.22);
        const quadW = quadH * cellAspect;

        const phraseId = phraseCursor % phraseCount;
        phraseCursor++;

        // Best showcase candidates sit cleanly on middle-outer upper petals facing outward
        const isShowcaseCandidate = layer >= 0.45 && layer <= 0.94 && v >= 0.42 && v <= 0.88;

        particles.push({
          phraseId,
          group: 0,
          layer,
          scatterPos,
          budPos,
          budQuat,
          bloomPos,
          bloomQuat,
          scaleX: quadW,
          scaleY: quadH,
          color,
          swirlAngle: (rand() > 0.5 ? 1 : -1) * (1.4 + rand() * 2.4),
          phase: rand() * Math.PI * 2,
          isShowcaseCandidate,
        });
      }
    }
  }

  const petalCount = particles.length;

  // 2. SEPALS / CALYX (5 emerald-mint pointed sepals cradling the rose base)
  const sepalCount = 5;
  for (let s = 0; s < sepalCount; s++) {
    const baseAngle = (s / sepalCount) * Math.PI * 2 + 0.3;
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows;
      const cols = Math.max(1, Math.round((1 - v * 0.72) * 5));
      for (let c = 0; c < cols; c++) {
        const u = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const halfW = 0.24 * (1 - v * 0.78);
        const theta = baseAngle + u * halfW * 1.1;

        // In bud: sepals hug slightly up around base; in bloom: gently curl downward
        const budR = 0.22 + v * 0.58;
        const budY = -0.36 + v * 0.46 - v * v * 0.28 + ROSE_Y_OFFSET;

        const bloomR = 0.24 + v * 1.15;
        const bloomY = -0.38 - v * 0.24 - v * v * 0.48 + ROSE_Y_OFFSET;

        const budPos = new THREE.Vector3(Math.cos(theta) * budR, budY, Math.sin(theta) * budR);
        const bloomPos = new THREE.Vector3(
          Math.cos(theta) * bloomR,
          bloomY,
          Math.sin(theta) * bloomR
        );

        const tangentX = new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta)).normalize();
        const radial = new THREE.Vector3(Math.cos(theta), -0.35, Math.sin(theta)).normalize();
        const upY = new THREE.Vector3().crossVectors(radial, tangentX).normalize();
        const quat = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(tangentX, upY, radial)
        );

        const scatterPos = new THREE.Vector3(
          Math.cos(theta) * (4.5 + rand() * 4.5),
          -2.5 + rand() * 3.0,
          Math.sin(theta) * (4.5 + rand() * 4.5)
        );

        const color = new THREE.Color()
          .copy(COL_DEEP_EMERALD)
          .lerp(COL_PASTEL_EMERALD, v * 0.7)
          .lerp(COL_MINT_GLOW, rand() * 0.3);

        const quadH = 0.115 * (0.9 + rand() * 0.2);

        particles.push({
          phraseId: phraseCursor % phraseCount,
          group: 1,
          layer: v * 0.22, // appears at top of stem growth
          scatterPos,
          budPos,
          budQuat: quat.clone(),
          bloomPos,
          bloomQuat: quat,
          scaleX: quadH * cellAspect,
          scaleY: quadH,
          color,
          swirlAngle: 1.5,
          phase: rand() * Math.PI * 2,
          isShowcaseCandidate: false,
        });
        phraseCursor++;
      }
    }
  }

  // 3. CURVED STEM (~510 phrases woven along a graceful S-curve)
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, ROSE_Y_OFFSET - 0.34, 0.0),
    new THREE.Vector3(-0.08, ROSE_Y_OFFSET - 1.55, 0.06),
    new THREE.Vector3(0.14, ROSE_Y_OFFSET - 2.95, -0.05),
    new THREE.Vector3(-0.04, ROSE_Y_OFFSET - 4.35, 0.08),
    new THREE.Vector3(0.18, ROSE_Y_OFFSET - 5.65, -0.06),
  ]);

  const stemRings = 86;
  for (let i = 0; i < stemRings; i++) {
    const t = i / (stemRings - 1);
    const center = stemCurve.getPoint(t);
    const tangent = stemCurve.getTangent(t).normalize();
    const radius = THREE.MathUtils.lerp(0.17, 0.115, t);
    const aroundCount = 6;

    for (let j = 0; j < aroundCount; j++) {
      const angle = (j / aroundCount) * Math.PI * 2 + t * 9.0; // gentle helical weave
      const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).normalize();
      const pos = center.clone().addScaledVector(radial, radius);

      const xAxis = new THREE.Vector3().crossVectors(tangent, radial).normalize();
      const yAxis = tangent.clone().negate(); // upright along stem
      const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
      const quat = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
      );

      const scatterPos = new THREE.Vector3(
        (rand() - 0.5) * 9.0,
        pos.y - 2.0 - rand() * 3.0,
        (rand() - 0.5) * 9.0
      );

      const color = new THREE.Color()
        .copy(COL_DEEP_EMERALD)
        .lerp(COL_PASTEL_EMERALD, 0.35 + (1 - t) * 0.45)
        .lerp(COL_MINT_GLOW, rand() * 0.25);

      const quadH = 0.102 * (0.9 + rand() * 0.18);

      particles.push({
        phraseId: phraseCursor % phraseCount,
        group: 1,
        layer: 0.1 + t * 0.75, // weaves downward from base to tip
        scatterPos,
        budPos: pos.clone(),
        budQuat: quat.clone(),
        bloomPos: pos,
        bloomQuat: quat,
        scaleX: quadH * cellAspect,
        scaleY: quadH,
        color,
        swirlAngle: 1.2,
        phase: rand() * Math.PI * 2,
        isShowcaseCandidate: false,
      });
      phraseCursor++;
    }
  }

  // 4. TWO GRACEFUL ARCHED ROSE LEAVES (~225 phrases each)
  const leafConfigs = [
    { stemT: 0.38, yaw: 0.45, side: 1, length: 2.25, width: 0.92, droop: 0.48 },
    { stemT: 0.62, yaw: Math.PI + 0.35, side: -1, length: 2.05, width: 0.86, droop: 0.52 },
  ];

  for (const leaf of leafConfigs) {
    const attach = stemCurve.getPoint(leaf.stemT);
    const leafDir = new THREE.Vector3(Math.cos(leaf.yaw), 0, Math.sin(leaf.yaw)).normalize();
    const leafRight = new THREE.Vector3(-leafDir.z, 0, leafDir.x).normalize();

    const rows = 20;
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows; // 0 = petiole attach, 1 = pointed tip
      // Tapered rose-leaf silhouette with subtle botanical serration
      const serration = 1 + 0.055 * Math.sin(v * Math.PI * 10);
      const widthEnv = Math.sin(Math.pow(v, 0.72) * Math.PI) * serration;
      const cols = Math.max(2, Math.round(13 * (0.25 + 0.75 * widthEnv)));

      for (let c = 0; c < cols; c++) {
        const u = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const along = 0.16 + v * leaf.length;
        const across = u * leaf.width * widthEnv;

        // Natural upward arch then gentle droop at the leaf tip + V-fold midrib
        const archY = Math.sin(v * Math.PI * 0.82) * 0.34 - Math.pow(v, 2.2) * leaf.droop;
        const midribFold = Math.abs(u) * 0.16 * widthEnv;

        const pos = attach
          .clone()
          .addScaledVector(leafDir, along)
          .addScaledVector(leafRight, across);
        pos.y += archY + midribFold;

        // Orientation along the leaf blade facing slightly upward toward viewer
        const xAxis = leafDir.clone().multiplyScalar(leaf.side >= 0 ? 1 : -1);
        const normal = new THREE.Vector3(
          leafRight.x * -Math.sign(u) * 0.18,
          0.92,
          leafRight.z * -Math.sign(u) * 0.18
        ).normalize();
        const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
        const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
        const quat = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
        );

        const scatterPos = pos
          .clone()
          .add(new THREE.Vector3((rand() - 0.5) * 6, -2.5 - rand() * 2, (rand() - 0.5) * 6));

        // Luminous emerald midrib fading to pastel mint leaf edges
        const color = new THREE.Color()
          .copy(COL_DEEP_EMERALD)
          .lerp(COL_PASTEL_EMERALD, 0.3 + Math.abs(u) * 0.45)
          .lerp(COL_MINT_GLOW, v * 0.45)
          .lerp(COL_SOFT_MINT, rand() * 0.25);

        const quadH = 0.108 * (0.88 + rand() * 0.22);

        particles.push({
          phraseId: phraseCursor % phraseCount,
          group: 1,
          layer: 0.45 + v * 0.52, // unfurls cleanly as stem completes
          scatterPos,
          budPos: pos.clone(),
          budQuat: quat.clone(),
          bloomPos: pos,
          bloomQuat: quat,
          scaleX: quadH * cellAspect,
          scaleY: quadH,
          color,
          swirlAngle: 1.6,
          phase: rand() * Math.PI * 2,
          isShowcaseCandidate: false,
        });
        phraseCursor++;
      }
    }
  }

  // Pick a great visible outer-petal instance for every phraseId so Surprise Me & Drawer always land cleanly
  const bestInstanceByPhrase = new Map<number, number>();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.isShowcaseCandidate && !bestInstanceByPhrase.has(p.phraseId)) {
      bestInstanceByPhrase.set(p.phraseId, i);
    }
  }
  // Fallback if any phrase wasn't in the showcase band
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!bestInstanceByPhrase.has(p.phraseId)) {
      bestInstanceByPhrase.set(p.phraseId, i);
    }
  }

  return {
    particles,
    totalCount: particles.length,
    petalCount,
    stemCount: particles.length - petalCount,
    bestInstanceByPhrase,
  };
}
