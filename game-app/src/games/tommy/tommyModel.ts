import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TommyTexturePack } from './tommyTextures';

export interface TommyAnimationState {
  time: number;
  dt: number;
  slowFactor: number;
  isJumping: boolean;
  jumpProgress: number;
  isSliding: boolean;
  laneTilt: number;
  invulnerable: boolean;
  invulnTimer: number;
  shieldActive: boolean;
  playerY: number;
}

type AnimStateKey = 'run' | 'jump' | 'slide';

const TOMMY_MODEL_URL = './models/tommy.glb';
const TOMMY_EMISSIVE_URL = './models/tommy_emissive.png';
const TARGET_MODEL_HEIGHT = 2.3;

/**
 * GLB-backed 3D character container for Tommy:
 * - Loads `./models/tommy.glb` offline via Three.js GLTFLoader (Vite + Capacitor Android compatible)
 * - Binds `./models/tommy_emissive.png` (flipY = false for glTF UV space) for glowing cyan trims & lightning bolt
 * - Auto-scales to match gameplay height/footprint, orients facing forward (-Z), and aligns feet to y = 0 via Box3
 * - Mounts inside the existing `root` / `body` THREE.Group so dynamic contact shadow, hair lightning arcs,
 *   energy shield bubble, player light, and sparks follow seamlessly
 * - Supports THREE.AnimationMixer clips (run/jump/slide) when present, with smooth procedural fallback animations
 *   when the GLB is a static mesh
 */
export class TommyCharacterRig {
  public readonly root: THREE.Group;
  public readonly body: THREE.Group;
  public readonly contactShadow: THREE.Mesh;

  private modelPivot: THREE.Group;
  private hairArcsGroup: THREE.Group;
  private hairArcs: THREE.Group[] = [];
  private shieldBubble: THREE.Mesh;
  private shieldInnerRing: THREE.Mesh;
  private emissiveTexture: THREE.Texture | null = null;

  // AnimationMixer state (ready for rigged/animated GLB clips!)
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<AnimStateKey, THREE.AnimationAction>> = {};
  private activeClipKey: AnimStateKey | null = null;
  private hasClipAnimations = false;

  // Procedural fallback animation state (used when GLB has no animation clips)
  private runPhase = 0;
  private wasJumping = false;
  private landSquash = 0;
  private disposed = false;

  constructor(textures: TommyTexturePack) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.modelPivot = new THREE.Group();
    this.body.add(this.modelPivot);
    this.root.add(this.body);

    // 1. Dynamic grounded contact shadow (always stays on floor y = 0.03)
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    // 2. Crackling electric cyan lightning arcs orbiting around Tommy's spiky hair
    this.hairArcsGroup = new THREE.Group();
    this.hairArcsGroup.position.set(0, TARGET_MODEL_HEIGHT * 0.82, 0);
    this.body.add(this.hairArcsGroup);
    this.buildHairLightningArcs(textures);

    // 3. Hexagonal glowing energy shield bubble (activated by Shield bonus)
    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.48, 22, 18),
      new THREE.MeshBasicMaterial({
        map: textures.hexShieldBubble,
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.shieldBubble.position.y = 1.25;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    this.shieldInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.46, 0.035, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    this.shieldInnerRing.position.y = 1.25;
    this.shieldInnerRing.visible = false;
    this.root.add(this.shieldInnerRing);

    // 4. Load emissive map (glTF UV space: flipY = false) & PBR GLB model offline
    const texLoader = new THREE.TextureLoader();
    this.emissiveTexture = texLoader.load(TOMMY_EMISSIVE_URL);
    this.emissiveTexture.flipY = false;
    this.emissiveTexture.colorSpace = THREE.SRGBColorSpace;

    this.loadGlbModel();
  }

  private buildHairLightningArcs(textures: TommyTexturePack): void {
    const arcMat = new THREE.MeshBasicMaterial({ color: 0x5ceeff });
    for (let i = 0; i < 4; i++) {
      const arcGroup = new THREE.Group();
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.08, 0.11, 0.02),
        new THREE.Vector3(-0.04, 0.2, -0.02),
        new THREE.Vector3(0.06, 0.32, 0.03),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const bolt = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.02, 5, false), arcMat);
      arcGroup.add(bolt);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.glowSprite,
          color: 0x00e5ff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          opacity: 0.58,
          depthWrite: false,
        })
      );
      halo.scale.set(0.42, 0.42, 1);
      halo.position.set(0.02, 0.16, 0);
      arcGroup.add(halo);

      const side = i % 2 === 0 ? -1 : 1;
      arcGroup.position.set(side * (0.48 + (i >= 2 ? 0.06 : 0)), i >= 2 ? 0.16 : 0, -0.02);
      arcGroup.rotation.z = side * -0.45;
      arcGroup.userData = { side, idx: i };
      this.hairArcsGroup.add(arcGroup);
      this.hairArcs.push(arcGroup);
    }
  }

  private loadGlbModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      TOMMY_MODEL_URL,
      (gltf) => {
        if (this.disposed) {
          this.disposeObject3D(gltf.scene);
          return;
        }

        const model = gltf.scene;

        // Enable shadows, connect emissive map & calibrate PBR materials for ACESFilmicToneMapping
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of materials) {
              if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                const std = mat as THREE.MeshStandardMaterial;
                if (std.map) {
                  std.map.colorSpace = THREE.SRGBColorSpace;
                }
                if (this.emissiveTexture) {
                  std.emissive = new THREE.Color(0xffffff);
                  std.emissiveMap = this.emissiveTexture;
                  std.emissiveIntensity = 1.35;
                }
                std.envMapIntensity = 1.05;
                std.needsUpdate = true;
              }
            }
          }
        });

        // 1. Scale model uniformly to match Tommy's gameplay height (2.30 units)
        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        if (rawSize.y > 0.001) {
          const scaleFactor = TARGET_MODEL_HEIGHT / rawSize.y;
          model.scale.setScalar(scaleFactor);
        }

        // 2. Rotate model so its front (+Z in glTF) faces forward down the corridor (-Z), seen from behind
        model.rotation.y = Math.PI;
        model.updateMatrixWorld(true);

        // 3. Align feet precisely to floor (y = 0) and center X/Z using Box3
        const alignedBox = new THREE.Box3().setFromObject(model);
        const alignedCenter = new THREE.Vector3();
        const alignedSize = new THREE.Vector3();
        alignedBox.getCenter(alignedCenter);
        alignedBox.getSize(alignedSize);

        model.position.x -= alignedCenter.x;
        model.position.z -= alignedCenter.z;
        model.position.y -= alignedBox.min.y;

        this.modelPivot.clear();
        this.modelPivot.add(model);

        // Position hair lightning arcs cleanly at the top of Tommy's head
        this.hairArcsGroup.position.set(0, alignedSize.y * 0.84, 0);

        // 4. Setup AnimationMixer if the GLB contains animation clips
        if (gltf.animations && gltf.animations.length > 0) {
          this.setupAnimations(model, gltf.animations);
        }
      },
      undefined,
      (err) => {
        console.error('Errore nel caricamento del modello 3D di Tommy:', err);
      }
    );
  }

  private setupAnimations(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    this.mixer = new THREE.AnimationMixer(model);

    const findClip = (patterns: RegExp[]): THREE.AnimationClip | undefined =>
      clips.find((c) => patterns.some((rx) => rx.test(c.name)));

    const runClip = findClip([/run/i, /sprint/i, /jog/i, /walk/i]) ?? clips[0];
    const jumpClip = findClip([/jump/i, /leap/i, /air/i]);
    const slideClip = findClip([/slide/i, /crouch/i, /duck/i, /roll/i]);

    if (runClip) {
      this.actions.run = this.mixer.clipAction(runClip);
    }
    if (jumpClip) {
      const act = this.mixer.clipAction(jumpClip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      this.actions.jump = act;
    }
    if (slideClip) {
      const act = this.mixer.clipAction(slideClip);
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
      this.actions.slide = act;
    }

    this.hasClipAnimations = Object.keys(this.actions).length > 0;
    if (this.actions.run) {
      this.actions.run.play();
      this.activeClipKey = 'run';
    }
  }

  private transitionClip(target: AnimStateKey): void {
    if (!this.mixer || !this.hasClipAnimations) return;
    const nextAction = this.actions[target] ?? this.actions.run;
    if (!nextAction || this.activeClipKey === target) return;

    const prevAction = this.activeClipKey ? this.actions[this.activeClipKey] : null;
    nextAction.reset().fadeIn(0.14).play();
    if (prevAction && prevAction !== nextAction) {
      prevAction.fadeOut(0.14);
    }
    this.activeClipKey = target;
  }

  public update(state: TommyAnimationState): void {
    const {
      dt,
      time,
      slowFactor,
      isJumping,
      isSliding,
      laneTilt,
      invulnerable,
      invulnTimer,
      shieldActive,
      playerY,
    } = state;

    // 1. Dynamic grounded contact shadow stays at y = 0.03 regardless of jump height
    this.contactShadow.position.y = 0.03 - playerY;
    const heightScale = THREE.MathUtils.clamp(1.0 - playerY * 0.22, 0.42, 1.0);
    if (isSliding) {
      this.contactShadow.scale.set(0.95, 1.58, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.78;
    } else {
      this.contactShadow.scale.set(heightScale, heightScale, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.82 * heightScale;
    }

    const lerp = (a: number, b: number, speed: number) =>
      THREE.MathUtils.lerp(a, b, Math.min(1, dt * speed));

    // Landing squash feedback
    if (this.wasJumping && !isJumping) {
      this.landSquash = 1.0;
    }
    this.wasJumping = isJumping;
    if (this.landSquash > 0) {
      this.landSquash = Math.max(0, this.landSquash - dt * 5.5);
    }

    // 2. Drive AnimationMixer clips if the GLB has animations
    if (this.mixer && this.hasClipAnimations) {
      this.mixer.timeScale = slowFactor;
      this.mixer.update(dt);
      if (isSliding) this.transitionClip('slide');
      else if (isJumping) this.transitionClip('jump');
      else this.transitionClip('run');
    }

    // 3. Smooth procedural container motion (primary animation for static GLB, subtle polish if rigged)
    const hasDedicatedSlideClip = Boolean(this.actions.slide);

    if (isSliding) {
      // Back-slide pose: tilt backward cleanly, lower Y & slightly compact scale to clear high lasers/cryo pipes
      const targetRotX = hasDedicatedSlideClip ? 0.15 : 1.06;
      const targetPosY = hasDedicatedSlideClip ? 0.0 : 0.46;
      const targetPosZ = hasDedicatedSlideClip ? 0.0 : -0.58;
      const targetScaleY = hasDedicatedSlideClip ? 1.0 : 0.84;

      this.body.position.y = lerp(this.body.position.y, targetPosY, 18);
      this.body.position.z = lerp(this.body.position.z, targetPosZ, 16);
      this.body.rotation.x = lerp(this.body.rotation.x, targetRotX, 18);
      this.body.rotation.y = lerp(this.body.rotation.y, 0, 14);
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt * 0.4, 14);
      this.body.scale.set(
        lerp(this.body.scale.x, 1.04, 14),
        lerp(this.body.scale.y, targetScaleY, 16),
        lerp(this.body.scale.z, 1.04, 14)
      );
    } else if (isJumping) {
      // Agile jump pose: energetic forward pitch, subtle upward stretch
      const pitch = THREE.MathUtils.clamp(-0.26 + playerY * 0.08, -0.32, 0.16);
      this.body.position.y = lerp(this.body.position.y, 0.06, 14);
      this.body.position.z = lerp(this.body.position.z, 0.0, 14);
      this.body.rotation.x = lerp(this.body.rotation.x, pitch, 12);
      this.body.rotation.y = lerp(this.body.rotation.y, laneTilt * 0.35, 10);
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt * 0.85, 12);
      this.body.scale.set(
        lerp(this.body.scale.x, 0.96, 12),
        lerp(this.body.scale.y, 1.06, 12),
        lerp(this.body.scale.z, 0.96, 12)
      );
    } else {
      // Continuous sprint: rhythmic bobbing, alternating stride rock/twist, athletic forward lean
      this.runPhase += dt * 15.0 * slowFactor;
      const stride = Math.sin(this.runPhase);
      const bob = Math.abs(stride);

      const bobAmp = this.hasClipAnimations ? 0.04 : 0.15;
      const rockAmp = this.hasClipAnimations ? 0.02 : 0.085;
      const twistAmp = this.hasClipAnimations ? 0.0 : 0.09;

      const squashY = 1.0 - this.landSquash * 0.14;
      const squashXZ = 1.0 + this.landSquash * 0.09;

      this.body.position.y = lerp(this.body.position.y, bob * bobAmp, 22);
      this.body.position.z = lerp(this.body.position.z, 0.0, 14);
      this.body.rotation.x = lerp(this.body.rotation.x, -0.14 - bob * 0.04, 14);
      this.body.rotation.y = lerp(this.body.rotation.y, stride * twistAmp, 14);
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt + stride * rockAmp, 14);
      this.body.scale.set(
        lerp(this.body.scale.x, squashXZ, 16),
        lerp(this.body.scale.y, squashY, 16),
        lerp(this.body.scale.z, squashXZ, 16)
      );
    }

    // 4. Crackling cyan lightning hair arcs
    for (const arc of this.hairArcs) {
      const idx = arc.userData.idx as number;
      const pulse = 0.72 + Math.sin(time * 0.018 + idx * 1.9) * 0.36;
      arc.scale.setScalar(pulse);
      arc.rotation.y = Math.sin(time * 0.01 + idx) * 0.5;
    }

    // 5. Invulnerability blink & hexagonal energy shield bubble
    this.body.visible = !invulnerable || Math.floor(invulnTimer * 14) % 2 === 0;
    this.shieldBubble.visible = shieldActive;
    this.shieldInnerRing.visible = shieldActive;
    if (shieldActive) {
      this.shieldBubble.rotation.y += dt * 1.4;
      this.shieldBubble.rotation.x = Math.sin(time * 0.002) * 0.25;
      this.shieldInnerRing.rotation.x = time * 0.003;
      this.shieldInnerRing.rotation.y = time * 0.0022;
    }
  }

  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m?.dispose();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.emissiveTexture?.dispose();
    this.emissiveTexture = null;
    this.disposeObject3D(this.modelPivot);
  }
}
