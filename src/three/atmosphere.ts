import * as THREE from 'three';

export interface AtmosphereLayers {
  group: THREE.Group;
  update: (elapsed: number, bloomProgress: number) => void;
  dispose: () => void;
}

function createBokehTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 245, 250, 1)');
  grad.addColorStop(0.28, 'rgba(255, 196, 220, 0.72)');
  grad.addColorStop(0.62, 'rgba(244, 114, 182, 0.22)');
  grad.addColorStop(1, 'rgba(244, 114, 182, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeartTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2 + 4);
  const s = size * 0.26;

  // Soft outer aura
  ctx.shadowColor = 'rgba(255, 120, 175, 0.95)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffe4ee';

  ctx.beginPath();
  ctx.moveTo(0, s * 0.85);
  ctx.bezierCurveTo(-s * 1.45, -s * 0.1, -s * 1.15, -s * 1.35, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 1.15, -s * 1.35, s * 1.45, -s * 0.1, 0, s * 0.85);
  ctx.closePath();
  ctx.fill();

  // Crisp glowing heart core
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAuraTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(244, 63, 126, 0.28)');
  grad.addColorStop(0.45, 'rgba(157, 23, 77, 0.12)');
  grad.addColorStop(1, 'rgba(40, 10, 38, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAtmosphere(): AtmosphereLayers {
  const group = new THREE.Group();

  // 1. Soft rose-plum backlit aura behind the bloom
  const auraTex = createAuraTexture();
  const auraMat = new THREE.SpriteMaterial({
    map: auraTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  });
  const auraSprite = new THREE.Sprite(auraMat);
  auraSprite.position.set(0, 1.5, -1.6);
  auraSprite.scale.set(9.5, 9.5, 1);
  group.add(auraSprite);

  // 2. Drifting bokeh sparkles (~220 particles)
  const bokehCount = 220;
  const bokehGeo = new THREE.BufferGeometry();
  const bokehPos = new Float32Array(bokehCount * 3);
  const bokehColor = new Float32Array(bokehCount * 3);
  const bokehScale = new Float32Array(bokehCount);
  const bokehSeed = new Float32Array(bokehCount);

  const bokehPalette = [
    new THREE.Color('#ffd1e3'),
    new THREE.Color('#ff9ec4'),
    new THREE.Color('#ffe2b8'),
    new THREE.Color('#f472b6'),
    new THREE.Color('#fbcfe8'),
  ];

  for (let i = 0; i < bokehCount; i++) {
    const r = 3.6 + Math.random() * 14.0;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.45) * 14.0;

    bokehPos[i * 3] = Math.cos(theta) * r;
    bokehPos[i * 3 + 1] = y;
    bokehPos[i * 3 + 2] = Math.sin(theta) * r;

    const c = bokehPalette[i % bokehPalette.length];
    bokehColor[i * 3] = c.r;
    bokehColor[i * 3 + 1] = c.g;
    bokehColor[i * 3 + 2] = c.b;

    bokehScale[i] = 0.25 + Math.random() * 0.95;
    bokehSeed[i] = Math.random() * Math.PI * 2;
  }

  bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute('aColor', new THREE.BufferAttribute(bokehColor, 3));
  bokehGeo.setAttribute('aScale', new THREE.BufferAttribute(bokehScale, 1));
  bokehGeo.setAttribute('aSeed', new THREE.BufferAttribute(bokehSeed, 1));

  const bokehTex = createBokehTexture();
  const bokehMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: bokehTex },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aScale;
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        // Gentle upward dreamy drift with seamless wrap
        pos.y = mod(pos.y + uTime * (0.14 + aScale * 0.08) + 7.0, 14.0) - 7.0;
        pos.x += sin(uTime * 0.45 + aSeed) * 0.28;
        pos.z += cos(uTime * 0.38 + aSeed * 1.3) * 0.28;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (28.0 * aScale * uPixelRatio) / max(1.0, -mvPosition.z);

        vColor = aColor;
        float twinkle = 0.45 + 0.55 * sin(uTime * 1.6 + aSeed * 3.1);
        float edgeFade = smoothstep(-7.0, -4.5, pos.y) * smoothstep(7.0, 4.5, pos.y);
        vAlpha = twinkle * edgeFade * 0.55;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float alpha = tex.a * vAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vColor * tex.rgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  group.add(bokehPoints);

  // 3. Tiny glowing heart particles (~88 hearts rising gently around the rose)
  const heartCount = 88;
  const heartGeo = new THREE.BufferGeometry();
  const heartPos = new Float32Array(heartCount * 3);
  const heartColor = new Float32Array(heartCount * 3);
  const heartScale = new Float32Array(heartCount);
  const heartSeed = new Float32Array(heartCount);

  const heartPalette = [
    new THREE.Color('#ff85b3'),
    new THREE.Color('#ff9e92'),
    new THREE.Color('#ffc2d8'),
    new THREE.Color('#f43f7e'),
  ];

  for (let i = 0; i < heartCount; i++) {
    const r = 1.8 + Math.random() * 8.2;
    const theta = Math.random() * Math.PI * 2;
    const y = -4.5 + Math.random() * 10.5;

    heartPos[i * 3] = Math.cos(theta) * r;
    heartPos[i * 3 + 1] = y;
    heartPos[i * 3 + 2] = Math.sin(theta) * r;

    const c = heartPalette[i % heartPalette.length];
    heartColor[i * 3] = c.r;
    heartColor[i * 3 + 1] = c.g;
    heartColor[i * 3 + 2] = c.b;

    heartScale[i] = 0.42 + Math.random() * 0.65;
    heartSeed[i] = Math.random() * Math.PI * 2;
  }

  heartGeo.setAttribute('position', new THREE.BufferAttribute(heartPos, 3));
  heartGeo.setAttribute('aColor', new THREE.BufferAttribute(heartColor, 3));
  heartGeo.setAttribute('aScale', new THREE.BufferAttribute(heartScale, 1));
  heartGeo.setAttribute('aSeed', new THREE.BufferAttribute(heartSeed, 1));

  const heartTex = createHeartTexture();
  const heartMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBloom: { value: 0 },
      uMap: { value: heartTex },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aScale;
      attribute float aSeed;
      uniform float uTime;
      uniform float uBloom;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        float speed = 0.22 + aScale * 0.14;
        pos.y = mod(pos.y + uTime * speed + 5.0, 11.0) - 5.0;
        pos.x += sin(uTime * 0.7 + aSeed) * 0.35;
        pos.z += cos(uTime * 0.6 + aSeed * 1.4) * 0.35;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (24.0 * aScale * (0.8 + 0.25 * uBloom) * uPixelRatio) / max(1.0, -mvPosition.z);

        vColor = aColor;
        float pulse = 0.55 + 0.45 * sin(uTime * 1.9 + aSeed * 2.5);
        float verticalFade = smoothstep(-5.0, -3.0, pos.y) * smoothstep(6.0, 3.6, pos.y);
        vAlpha = pulse * verticalFade * (0.38 + 0.32 * uBloom);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float alpha = tex.a * vAlpha;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor * tex.rgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const heartPoints = new THREE.Points(heartGeo, heartMat);
  group.add(heartPoints);

  return {
    group,
    update(elapsed: number, bloomProgress: number) {
      bokehMat.uniforms.uTime.value = elapsed;
      heartMat.uniforms.uTime.value = elapsed;
      heartMat.uniforms.uBloom.value = bloomProgress;
      auraMat.opacity = 0.48 + 0.32 * bloomProgress + Math.sin(elapsed * 1.1) * 0.05;
      const auraS = 8.2 + 2.2 * bloomProgress;
      auraSprite.scale.set(auraS, auraS, 1);
    },
    dispose() {
      bokehGeo.dispose();
      bokehMat.dispose();
      bokehTex.dispose();
      heartGeo.dispose();
      heartMat.dispose();
      heartTex.dispose();
      auraMat.dispose();
      auraTex.dispose();
    },
  };
}
