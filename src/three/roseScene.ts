import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RomanticPhrase } from '../data/phrases';
import { createAtmosphere, AtmosphereLayers } from './atmosphere';
import { buildRoseLayout, RoseLayoutData } from './roseGeometry';
import { createTextAtlas } from './textAtlas';

export type AnimationPhase = 'bud' | 'stem' | 'bloom' | 'forYou';

export interface PhaseState {
  phase: AnimationPhase;
  phaseIndex: number; // 0..3
  overallProgress: number; // 0..1 across Phases 1-3
  isInteractive: boolean;
}

export interface RoseSceneCallbacks {
  onPhaseChange?: (state: PhaseState) => void;
  onPhraseSelect?: (phrase: RomanticPhrase, instanceId: number) => void;
  onWordCountReady?: (count: number) => void;
  onContextLost?: (lost: boolean) => void;
}

// Phase durations (seconds)
const DUR_BUD = 3.4;
const DUR_STEM = 2.8;
const DUR_BLOOM = 4.0;
const TOTAL_INTRO = DUR_BUD + DUR_STEM + DUR_BLOOM; // 10.2s

// Reusable scratch math objects (zero per-frame GC)
const _pos = new THREE.Vector3();
const _swirlPos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scatterQuat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

function easeOutCubic(t: number): number {
  const x = 1 - Math.max(0, Math.min(1, t));
  return 1 - x * x * x;
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutQuint(t: number): number {
  const x = 1 - Math.max(0, Math.min(1, t));
  return 1 - x * x * x * x * x;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RoseSceneController {
  private container: HTMLElement;
  private phrases: RomanticPhrase[];
  private callbacks: RoseSceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremTexture: THREE.Texture | null = null;

  private layout: RoseLayoutData;
  private instancedMesh: THREE.InstancedMesh;
  private textMaterial: THREE.ShaderMaterial;
  private atlasTexture: THREE.CanvasTexture;
  private atmosphere: AtmosphereLayers;

  private raycaster = new THREE.Raycaster();
  private isSoftwareGl: boolean;
  private prefersReducedMotion: boolean;
  private disposed = false;
  private frameId = 0;

  // Timeline state
  private timelineSec = 0;
  private lastTickTime = 0;
  private elapsedTotal = 0;
  private lastPhase: AnimationPhase = 'bud';
  private lastReportedProgress = -1;
  private matricesSettled = false;

  // Interaction & Camera Fly-To state
  private hoveredId = -1;
  private selectedId = -1;
  private pointerDownPos = { x: 0, y: 0 };
  private isDragging = false;
  private lastHoverRaycast = 0;
  private userHasInteracted = false;

  private flyActive = false;
  private flyCamTarget = new THREE.Vector3();
  private flyLookTarget = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    phrases: RomanticPhrase[],
    callbacks: RoseSceneCallbacks = {}
  ) {
    this.container = container;
    this.phrases = phrases;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();
    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // 1. Renderer setup (transparent over CSS midnight-plum radial gradient)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Studio Environment & Balanced Warm/Cool Lighting
    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremTexture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xffd6e8, 0x241028, 0.9);
    const keyLight = new THREE.DirectionalLight(0xffe6f0, 1.3);
    keyLight.position.set(5, 8, 6);
    const rimLight = new THREE.DirectionalLight(0xff80b5, 0.8);
    rimLight.position.set(-6, 3, -5);
    this.scene.add(hemiLight, keyLight, rimLight);

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    this.camera.position.set(0.2, 3.6, 11.4);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.3, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.6;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.9;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 17.5;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI - 0.18;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.55;
    this.controls.enabled = false; // Unlocked smoothly in Phase 4

    this.controls.addEventListener('start', () => {
      this.userHasInteracted = true;
      this.flyActive = false;
      this.controls.autoRotate = false;
    });

    // 4. Build Unicode Text Atlas & Parametric 3D Rose Layout
    const maxTexSize = this.renderer.capabilities.maxTextureSize || 2048;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 4;
    const atlas = createTextAtlas(phrases, maxTexSize, maxAniso);
    this.atlasTexture = atlas.texture;

    const cellAspect = atlas.entries[0]?.aspect ?? 3.75;
    this.layout = buildRoseLayout(phrases.length, cellAspect);
    this.callbacks.onWordCountReady?.(this.layout.totalCount);

    // 5. Build InstancedMesh + Custom Glowing Unicode Shader
    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const count = this.layout.totalCount;

    const uvRects = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const groups = new Float32Array(count);
    const layers = new Float32Array(count);
    const phases = new Float32Array(count);
    const instanceIds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const p = this.layout.particles[i];
      const entry = atlas.entries[p.phraseId];

      uvRects[i * 4] = entry.uOffset;
      uvRects[i * 4 + 1] = entry.vOffset;
      uvRects[i * 4 + 2] = entry.uScale;
      uvRects[i * 4 + 3] = entry.vScale;

      colors[i * 3] = p.color.r;
      colors[i * 3 + 1] = p.color.g;
      colors[i * 3 + 2] = p.color.b;

      groups[i] = p.group;
      layers[i] = p.layer;
      phases[i] = p.phase;
      instanceIds[i] = i;
    }

    baseQuad.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRects, 4));
    baseQuad.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
    baseQuad.setAttribute('aGroup', new THREE.InstancedBufferAttribute(groups, 1));
    baseQuad.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layers, 1));
    baseQuad.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    baseQuad.setAttribute('aInstanceId', new THREE.InstancedBufferAttribute(instanceIds, 1));

    this.textMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: this.atlasTexture },
        uTime: { value: 0 },
        uBudAlpha: { value: 0 },
        uStemAlpha: { value: 0 },
        uBloomFactor: { value: 0 },
        uHoveredId: { value: -1 },
        uSelectedId: { value: -1 },
      },
      vertexShader: `
        attribute vec4 aUvRect;
        attribute vec3 aColor;
        attribute float aGroup;
        attribute float aLayer;
        attribute float aPhase;
        attribute float aInstanceId;

        uniform float uTime;
        uniform float uBudAlpha;
        uniform float uStemAlpha;
        uniform float uBloomFactor;
        uniform float uHoveredId;
        uniform float uSelectedId;

        varying vec2 vAtlasUv;
        varying vec3 vColor;
        varying float vOpacity;
        varying float vHighlight;
        varying float vDepthShade;

        void main() {
          vAtlasUv = vec2(
            aUvRect.x + uv.x * aUvRect.z,
            aUvRect.y + uv.y * aUvRect.w
          );

          float isHovered = 1.0 - step(0.5, abs(aInstanceId - uHoveredId));
          float isSelected = 1.0 - step(0.5, abs(aInstanceId - uSelectedId));
          float highlight = max(isHovered, isSelected);
          vHighlight = highlight;

          // Gently enlarge hovered/selected phrases toward the viewer
          vec3 localPos = position;
          float hoverScale = 1.0 + isHovered * 0.34 + isSelected * 0.44;
          localPos.xy *= hoverScale;
          localPos.z += highlight * 0.14;

          vec4 instPos = instanceMatrix * vec4(localPos, 1.0);

          // Delicate living breeze once petals bloom
          float breezeAmp = (aGroup < 0.5 ? (0.014 + 0.022 * aLayer) : 0.012) * (0.35 + 0.65 * uBloomFactor);
          instPos.x += sin(uTime * 1.15 + aPhase + instPos.y * 0.6) * breezeAmp;
          instPos.y += cos(uTime * 0.95 + aPhase * 1.3) * breezeAmp * 0.7;

          vec4 mvPosition = modelViewMatrix * instPos;
          gl_Position = projectionMatrix * mvPosition;

          // Subtle 3D chiaroscuro depth shading (inner heart stays lush deep crimson, outer tips glow brighter)
          float radialDist = length(instPos.xz);
          vDepthShade = aGroup < 0.5
            ? mix(0.84, 1.24, smoothstep(0.25, 3.1, radialDist))
            : mix(0.88, 1.16, smoothstep(-4.8, 0.8, instPos.y));

          // Per-group smooth entrance opacity
          float petalVis = smoothstep(0.0, 0.25, uBudAlpha);
          float stemVis = smoothstep(aLayer * 0.68, aLayer * 0.68 + 0.28, uStemAlpha);
          vOpacity = aGroup < 0.5 ? petalVis : stemVis;

          // Soft shimmering glow
          float shimmer = 0.94 + 0.12 * sin(uTime * 1.8 + aPhase * 2.1);
          vColor = aColor * shimmer;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;

        varying vec2 vAtlasUv;
        varying vec3 vColor;
        varying float vOpacity;
        varying float vHighlight;
        varying float vDepthShade;

        void main() {
          if (vOpacity < 0.01) discard;

          vec4 tex = texture2D(uAtlas, vAtlasUv);
          float alpha = tex.a * vOpacity;

          // Crisp cutout prevents overlapping quad boxes while preserving smooth anti-aliased strokes
          if (alpha < 0.13) discard;

          // Radiant warm rose-gold / pearl highlight on hovered or selected word
          vec3 highlightTint = vec3(1.0, 0.95, 0.97);
          vec3 finalColor = mix(vColor * vDepthShade, highlightTint * 1.45, vHighlight * 0.82);

          // Subtle extra luminance on crisp text core
          float coreBoost = smoothstep(0.35, 0.85, tex.a);
          finalColor *= (0.95 + 0.24 * coreBoost);

          gl_FragColor = vec4(finalColor, min(1.0, alpha * (1.08 + 0.35 * vHighlight)));
        }
      `,
      transparent: true,
      depthTest: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    this.instancedMesh = new THREE.InstancedMesh(baseQuad, this.textMaterial, count);
    this.instancedMesh.frustumCulled = false;
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.instancedMesh);

    // 6. Atmospheric Bokeh Sparkles & Tiny Glowing Hearts
    this.atmosphere = createAtmosphere();
    this.scene.add(this.atmosphere.group);

    // If user prefers reduced motion, start straight in lush full bloom
    if (this.prefersReducedMotion) {
      this.timelineSec = TOTAL_INTRO + 0.1;
      this.controls.enabled = true;
      this.camera.position.set(2.6, 3.1, 8.7);
      this.controls.target.set(0, 0.75, 0);
    }

    // Initial matrix fill
    this.updateParticleMatrices(this.timelineSec, true);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.bindEvents();

    // Start render loop
    this.lastTickTime = performance.now();
    this.emitPhaseState(true);
    this.tick();
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.handlePointerMove);
    el.addEventListener('pointerdown', this.handlePointerDown);
    el.addEventListener('pointerup', this.handlePointerUp);
    el.addEventListener('pointerleave', this.handlePointerLeave);
    el.addEventListener('webglcontextlost', this.handleContextLost, false);
    el.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost?.(false);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
  };

  private updatePointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastPhraseInstance(e: PointerEvent): number {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.instancedMesh, false);
    if (hits.length === 0) return -1;

    // Pick closest hit whose group is visible in the current phase
    const stemVisible = this.timelineSec > DUR_BUD + 0.25;
    for (let i = 0; i < hits.length; i++) {
      const id = hits[i].instanceId;
      if (id === undefined) continue;
      const p = this.layout.particles[id];
      if (p.group === 0 || stemVisible) {
        return id;
      }
    }
    return -1;
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.isDragging = false;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (e.buttons > 0) {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (dx * dx + dy * dy > 36) {
        this.isDragging = true;
      }
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverRaycast < 32) return;
    this.lastHoverRaycast = now;

    const hitId = this.raycastPhraseInstance(e);
    if (hitId !== this.hoveredId) {
      this.hoveredId = hitId;
      this.textMaterial.uniforms.uHoveredId.value = hitId;
      this.renderer.domElement.style.cursor = hitId >= 0 ? 'pointer' : 'grab';
    }
  };

  private handlePointerLeave = () => {
    if (this.hoveredId !== -1) {
      this.hoveredId = -1;
      this.textMaterial.uniforms.uHoveredId.value = -1;
    }
    this.renderer.domElement.style.cursor = 'default';
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const wasClick = dx * dx + dy * dy <= 42;
    this.isDragging = false;

    if (!wasClick) return;

    const hitId = this.raycastPhraseInstance(e);
    if (hitId >= 0) {
      this.selectInstance(hitId, false);
    }
  };

  private selectInstance(instanceId: number, flyCloser: boolean) {
    const particle = this.layout.particles[instanceId];
    if (!particle) return;

    this.selectedId = instanceId;
    this.textMaterial.uniforms.uSelectedId.value = instanceId;

    const phrase = this.phrases[particle.phraseId];
    if (phrase) {
      this.callbacks.onPhraseSelect?.(phrase, instanceId);
    }

    if (flyCloser) {
      // Ensure we are in interactive bloom view so the phrase is lushly unfurled
      if (this.timelineSec < TOTAL_INTRO) {
        this.timelineSec = TOTAL_INTRO + 0.05;
        this.matricesSettled = false;
        this.updateParticleMatrices(this.timelineSec, true);
        this.controls.enabled = true;
        this.emitPhaseState(true);
      }

      // Compute graceful close-up camera vantage directly facing the phrase's outward normal
      const targetPos = particle.bloomPos.clone();
      _worldNormal.set(0, 0, 1).applyQuaternion(particle.bloomQuat).normalize();

      // Blend outward normal with radial direction so camera never clips inside neighboring petals
      const radial = new THREE.Vector3(targetPos.x, 0.28, targetPos.z);
      if (radial.lengthSq() < 0.05) radial.set(0, 0.3, 1);
      radial.normalize();

      const viewDir = _worldNormal.clone().multiplyScalar(0.55).addScaledVector(radial, 0.45).normalize();
      const camPos = targetPos.clone().addScaledVector(viewDir, 3.6);
      camPos.y = Math.max(targetPos.y + 0.35, -1.0);

      this.flyLookTarget.copy(targetPos);
      this.flyCamTarget.copy(camPos);
      this.flyActive = true;
      this.controls.autoRotate = false;
    }
  }

  // Public API for React HUD
  public clearSelection() {
    this.selectedId = -1;
    this.textMaterial.uniforms.uSelectedId.value = -1;
  }

  public focusPhraseById(phraseId: number) {
    const instanceId = this.layout.bestInstanceByPhrase.get(phraseId);
    if (instanceId !== undefined) {
      this.selectInstance(instanceId, true);
    }
  }

  public surpriseMe(): RomanticPhrase {
    const currentPhraseId =
      this.selectedId >= 0 ? this.layout.particles[this.selectedId]?.phraseId : -1;
    let nextId = Math.floor(Math.random() * this.phrases.length);
    if (nextId === currentPhraseId) {
      nextId = (nextId + 1) % this.phrases.length;
    }
    this.focusPhraseById(nextId);
    return this.phrases[nextId];
  }

  public replayBloom() {
    this.clearSelection();
    this.flyActive = false;
    this.userHasInteracted = false;
    this.timelineSec = 0;
    this.matricesSettled = false;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.camera.position.set(0.2, 3.6, 11.4);
    this.controls.target.set(0, 1.3, 0);
    this.updateParticleMatrices(0, true);
    this.emitPhaseState(true);
  }

  public jumpToPhase(phase: AnimationPhase) {
    this.flyActive = false;
    this.matricesSettled = false;
    if (phase === 'bud') {
      this.clearSelection();
      this.timelineSec = 0.05;
      this.controls.enabled = false;
    } else if (phase === 'stem') {
      this.timelineSec = DUR_BUD + 0.05;
      this.controls.enabled = false;
    } else if (phase === 'bloom') {
      this.timelineSec = DUR_BUD + DUR_STEM + 0.05;
      this.controls.enabled = false;
    } else {
      this.timelineSec = TOTAL_INTRO + 0.05;
      this.controls.enabled = true;
      this.controls.autoRotate = !this.isSoftwareGl && !this.userHasInteracted;
      this.flyLookTarget.set(0, 0.72, 0);
      this.flyCamTarget.set(2.6, 3.1, 8.7);
      this.flyActive = true;
    }
    this.updateParticleMatrices(this.timelineSec, true);
    this.emitPhaseState(true);
  }

  private getCurrentPhase(): PhaseState {
    const t = this.timelineSec;
    const overallProgress = Math.max(0, Math.min(1, t / TOTAL_INTRO));
    if (t < DUR_BUD) {
      return { phase: 'bud', phaseIndex: 0, overallProgress, isInteractive: false };
    }
    if (t < DUR_BUD + DUR_STEM) {
      return { phase: 'stem', phaseIndex: 1, overallProgress, isInteractive: false };
    }
    if (t < TOTAL_INTRO) {
      return { phase: 'bloom', phaseIndex: 2, overallProgress, isInteractive: false };
    }
    return { phase: 'forYou', phaseIndex: 3, overallProgress: 1, isInteractive: true };
  }

  private emitPhaseState(force = false) {
    const state = this.getCurrentPhase();
    const progressDelta = Math.abs(state.overallProgress - this.lastReportedProgress);
    if (force || state.phase !== this.lastPhase || progressDelta >= 0.015) {
      this.lastPhase = state.phase;
      this.lastReportedProgress = state.overallProgress;
      this.callbacks.onPhaseChange?.(state);
    }
  }

  private updateParticleMatrices(t: number, force = false) {
    const budRaw = Math.max(0, Math.min(1, t / DUR_BUD));
    const stemRaw = Math.max(0, Math.min(1, (t - DUR_BUD) / DUR_STEM));
    const bloomRaw = Math.max(0, Math.min(1, (t - DUR_BUD - DUR_STEM) / DUR_BLOOM));

    this.textMaterial.uniforms.uBudAlpha.value = budRaw;
    this.textMaterial.uniforms.uStemAlpha.value = stemRaw;
    this.textMaterial.uniforms.uBloomFactor.value = easeInOutCubic(bloomRaw);

    if (this.matricesSettled && !force) {
      return;
    }

    const particles = this.layout.particles;
    const count = particles.length;

    for (let i = 0; i < count; i++) {
      const p = particles[i];

      if (p.group === 0) {
        // Petals: Phase 1 (swirl into tight bud) -> Phase 3 (unfurl layer by layer into full bloom)
        const staggerBud = p.layer * 0.24;
        const localBudT = easeOutQuint((budRaw - staggerBud) / (1 - staggerBud));

        // Outer petals start opening slightly ahead of inner heart for botanical grace
        const staggerBloom = (1 - p.layer) * 0.32;
        const localBloomT = easeInOutCubic((bloomRaw - staggerBloom) / (1 - staggerBloom));

        if (bloomRaw <= 0.0001) {
          // Swirl along curved helical path from 3D space into tight rosebud
          const angle = (1 - localBudT) * p.swirlAngle;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const sx = p.scatterPos.x * cosA - p.scatterPos.z * sinA;
          const sz = p.scatterPos.x * sinA + p.scatterPos.z * cosA;
          _swirlPos.set(sx, p.scatterPos.y, sz);

          _pos.lerpVectors(_swirlPos, p.budPos, localBudT);
          _scatterQuat.set(0, Math.sin(angle * 0.5), 0, Math.cos(angle * 0.5));
          _quat.slerpQuaternions(_scatterQuat, p.budQuat, localBudT);
        } else {
          // Smooth unfurl from tight rosebud to lush full bloom
          _pos.lerpVectors(p.budPos, p.bloomPos, localBloomT);
          _quat.slerpQuaternions(p.budQuat, p.bloomQuat, localBloomT);
        }

        const scalePop = 0.55 + 0.45 * localBudT;
        _scale.set(p.scaleX * scalePop, p.scaleY * scalePop, 1);
      } else {
        // Sepals, Stem & Two Leaves: Phase 2 weave into place, then sepals gently open in Phase 3
        const staggerStem = p.layer * 0.55;
        const localStemT = easeOutCubic((stemRaw - staggerStem) / Math.max(0.25, 1 - staggerStem));
        const localSepalBloom = easeInOutCubic(bloomRaw);

        if (bloomRaw <= 0.0001) {
          _pos.lerpVectors(p.scatterPos, p.budPos, localStemT);
          _quat.copy(p.budQuat);
        } else {
          _pos.lerpVectors(p.budPos, p.bloomPos, localSepalBloom);
          _quat.slerpQuaternions(p.budQuat, p.bloomQuat, localSepalBloom);
        }

        const sFactor = 0.35 + 0.65 * localStemT;
        _scale.set(p.scaleX * sFactor, p.scaleY * sFactor, 1);
      }

      _mat4.compose(_pos, _quat, _scale);
      this.instancedMesh.setMatrixAt(i, _mat4);
    }

    this.instancedMesh.instanceMatrix.needsUpdate = true;

    // Once full bloom completes, lock static matrices on GPU for effortless 60fps & crisp raycasting
    if (t >= TOTAL_INTRO + 0.02) {
      this.matricesSettled = true;
      this.instancedMesh.computeBoundingSphere();
    }
  }

  private updateCamera(delta: number) {
    const t = this.timelineSec;

    if (t < TOTAL_INTRO) {
      // Cinematic choreographed camera glide across Bud -> Stem -> Bloom
      if (t < DUR_BUD) {
        const u = easeInOutCubic(t / DUR_BUD);
        const angle = THREE.MathUtils.lerp(-0.45, 0.25, u);
        const radius = THREE.MathUtils.lerp(11.4, 7.2, u);
        _camGoal.set(
          Math.sin(angle) * radius,
          THREE.MathUtils.lerp(3.8, 2.55, u),
          Math.cos(angle) * radius
        );
        _targetGoal.set(0, THREE.MathUtils.lerp(1.75, 1.55, u), 0);
      } else if (t < DUR_BUD + DUR_STEM) {
        const u = easeInOutCubic((t - DUR_BUD) / DUR_STEM);
        const angle = THREE.MathUtils.lerp(0.25, 0.42, u);
        const radius = THREE.MathUtils.lerp(7.2, 9.8, u);
        _camGoal.set(
          Math.sin(angle) * radius,
          THREE.MathUtils.lerp(2.55, 0.55, u),
          Math.cos(angle) * radius
        );
        _targetGoal.set(0, THREE.MathUtils.lerp(1.55, 0.05, u), 0);
      } else {
        const u = easeInOutCubic((t - DUR_BUD - DUR_STEM) / DUR_BLOOM);
        const angle = THREE.MathUtils.lerp(0.42, 0.28, u);
        const radius = THREE.MathUtils.lerp(9.8, 8.9, u);
        _camGoal.set(
          Math.sin(angle) * radius,
          THREE.MathUtils.lerp(0.55, 3.15, u),
          Math.cos(angle) * radius
        );
        _targetGoal.set(0, THREE.MathUtils.lerp(0.05, 0.78, u), 0);
      }

      const lambda = 4.2;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoal.x, lambda, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoal.y, lambda, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoal.z, lambda, delta);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetGoal.x, lambda, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetGoal.y, lambda, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetGoal.z, lambda, delta);
      this.camera.lookAt(this.controls.target);
    } else {
      // Phase 4: Unlock OrbitControls cleanly once
      if (!this.controls.enabled) {
        this.controls.enabled = true;
        if (!this.userHasInteracted && !this.isSoftwareGl) {
          this.controls.autoRotate = true;
        }
      }

      // Smooth Fly-To camera transition for "Surprise Me" & Drawer selections
      if (this.flyActive) {
        const lambda = 4.5;
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          this.flyCamTarget.x,
          lambda,
          delta
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          this.flyCamTarget.y,
          lambda,
          delta
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          this.flyCamTarget.z,
          lambda,
          delta
        );
        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          this.flyLookTarget.x,
          lambda,
          delta
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          this.flyLookTarget.y,
          lambda,
          delta
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          this.flyLookTarget.z,
          lambda,
          delta
        );

        if (
          this.camera.position.distanceToSquared(this.flyCamTarget) < 0.006 &&
          this.controls.target.distanceToSquared(this.flyLookTarget) < 0.006
        ) {
          this.flyActive = false;
        }
      }

      this.controls.update();
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDelta = (now - this.lastTickTime) / 1000;
    this.lastTickTime = now;
    const delta = Math.min(0.1, Math.max(0.001, rawDelta));

    this.elapsedTotal += delta;
    if (this.timelineSec < TOTAL_INTRO + 0.25) {
      this.timelineSec += delta;
    }

    this.textMaterial.uniforms.uTime.value = this.elapsedTotal;
    this.updateParticleMatrices(this.timelineSec);
    this.updateCamera(delta);

    const bloomProgress = Math.max(0, Math.min(1, (this.timelineSec - DUR_BUD - DUR_STEM) / DUR_BLOOM));
    this.atmosphere.update(this.elapsedTotal, easeInOutCubic(bloomProgress));

    this.emitPhaseState(false);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.handlePointerMove);
    el.removeEventListener('pointerdown', this.handlePointerDown);
    el.removeEventListener('pointerup', this.handlePointerUp);
    el.removeEventListener('pointerleave', this.handlePointerLeave);
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    this.instancedMesh.geometry.dispose();
    this.textMaterial.dispose();
    this.atlasTexture.dispose();
    this.atmosphere.dispose();
    this.pmremTexture?.dispose();
    this.renderer.dispose();

    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
