/*
 * The note in three dimensions: paper with its engraving in relief, lit from the side so the
 * lines catch the light, casting a soft shadow on the page behind it.
 *
 * The scene draws only when something has changed (the pose, the size, the theme), never in an
 * idle loop: on a phone a canvas that redraws sixty times a second for nothing is a battery
 * spent on nothing.
 *
 * A pose says which part of the note to look at and where on the screen to put it, rather than
 * where the note is in space. The note is moved so that part lands there, which keeps every
 * pose correct at any window size.
 */
import * as THREE from "three";
import { NOTE_H, NOTE_W, REGIONS, drawBack, drawFront, heightPalette, type Palette } from "./note-art";

/** The note's size in scene units: as wide as it is in drawing units, a thousand to the unit. */
const W = NOTE_W / 1000;
const H = NOTE_H / 1000;
const FOV = 30;

export type Pose = {
  /** Rotation, in radians. */
  rx: number;
  ry: number;
  rz: number;
  /** The point of the note to look at, in note units from its centre (front face, y up). */
  fx: number;
  fy: number;
  /** How far the camera is from that point. */
  dist: number;
  /** Where that point sits on the screen, -1 to 1 from the centre (y up). */
  sx: number;
  sy: number;
  /** How much the paper curls. */
  bend: number;
};

/** A point of the front's drawing, as a focus. */
export function frontFocus(x: number, y: number) {
  return { fx: x / 1000 - W / 2, fy: H / 2 - y / 1000 };
}

/** A point of the back's drawing (as read from behind), as a focus. */
export function backFocus(x: number, y: number) {
  return { fx: -(x / 1000 - W / 2), fy: H / 2 - y / 1000 };
}

export class NoteScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
  private note = new THREE.Group();
  private front: THREE.Mesh;
  private back: THREE.Mesh;
  private frontMaterial: THREE.MeshStandardMaterial;
  private backMaterial: THREE.MeshStandardMaterial;
  private catcher: THREE.Mesh;
  private catcherMaterial = new THREE.ShadowMaterial({ opacity: 0.2, depthWrite: false });
  private key = new THREE.DirectionalLight(0xffffff, 0.75);
  private rake = new THREE.DirectionalLight(0xffffff, 0.4);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xd8d8d0, 0.62);
  private bendUniform = { value: 0 };
  private width = 1;
  private height = 1;
  private dirty = true;
  private last = "";
  private textureWidth: number;

  constructor(canvas: HTMLCanvasElement, { phone }: { phone: boolean }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;

    const maxTexture = this.renderer.capabilities.maxTextureSize;
    this.textureWidth = Math.min(phone ? 2048 : 4096, maxTexture);

    const segments = phone ? [72, 32] : [140, 60];
    const geometry = new THREE.PlaneGeometry(W, H, segments[0], segments[1]);
    this.frontMaterial = this.paper(THREE.FrontSide);
    this.backMaterial = this.paper(THREE.BackSide);
    this.front = new THREE.Mesh(geometry, this.frontMaterial);
    this.back = new THREE.Mesh(geometry, this.backMaterial);
    for (const mesh of [this.front, this.back]) {
      mesh.castShadow = true;
      // Drawn after the shadow sheet, which is transparent: in the same queue, order decides,
      // so the shadow can never be laid over the part of the note that dips behind it.
      mesh.renderOrder = 1;
      this.note.add(mesh);
    }
    this.scene.add(this.note);

    // A sheet behind the note that shows nothing but the note's shadow: the page it floats over.
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), this.catcherMaterial);
    this.catcher.receiveShadow = true;
    this.catcher.renderOrder = -1;
    this.scene.add(this.catcher);

    this.key.castShadow = true;
    this.key.shadow.mapSize.set(phone ? 512 : 1024, phone ? 512 : 1024);
    this.key.shadow.radius = 14;
    this.key.shadow.blurSamples = 16;
    this.key.shadow.bias = -0.0004;
    const shadowCamera = this.key.shadow.camera;
    shadowCamera.left = -2.4;
    shadowCamera.right = 2.4;
    shadowCamera.top = 2.4;
    shadowCamera.bottom = -2.4;
    shadowCamera.near = 0.1;
    shadowCamera.far = 14;
    this.key.target = this.note;
    this.scene.add(this.key, this.rake, this.hemi);
    this.rake.target = this.note;
  }

  /** Matte paper whose ink stands in relief, and which bends with the curl uniform. */
  private paper(side: THREE.Side) {
    const material = new THREE.MeshStandardMaterial({ side, roughness: 0.86, metalness: 0, bumpScale: 2.2, transparent: true });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uBend = this.bendUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uBend;")
        // A gentle curl along the note's length, with the slope worked out for the light.
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal = normalize(vec3(-uBend * position.x, 0.0, 1.0));\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif"
        )
        .replace("#include <begin_vertex>", "vec3 transformed = vec3(position);\ntransformed.z += 0.5 * uBend * (position.x * position.x - 1.38);");
    };
    return material;
  }

  /** Draws both faces in the theme's inks. Call again when the theme changes. */
  setPalette(palette: Palette) {
    const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const make = (canvas: HTMLCanvasElement, mirrored: boolean, color: boolean) => {
      const texture = new THREE.CanvasTexture(canvas);
      if (color) texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      if (mirrored) {
        // The back is seen from behind; mirrored here it reads the right way round.
        texture.wrapS = THREE.RepeatWrapping;
        texture.repeat.x = -1;
        texture.offset.x = 1;
      }
      return texture;
    };
    // The relief is its own drawing, ink raised on flat paper, at half the size: a little
    // softness is what a pressed line has.
    const relief = heightPalette(palette);
    const half = Math.round(this.textureWidth / 2);
    const faces = [
      [this.frontMaterial, make(drawFront(palette, this.textureWidth), false, true), make(drawFront(relief, half), false, false)],
      [this.backMaterial, make(drawBack(palette, this.textureWidth), true, true), make(drawBack(relief, half), true, false)]
    ] as const;
    for (const [material, map, bump] of faces) {
      material.map?.dispose();
      material.bumpMap?.dispose();
      material.map = map;
      material.bumpMap = bump;
      material.needsUpdate = true;
    }
    this.catcherMaterial.opacity = palette.dark ? 0.42 : 0.11;
    // Face on, the paper should come out as the drawing's own paper colour: most of the light
    // is even, and a smaller share rakes in from the side to lift the engraving.
    this.hemi.color.set(0xffffff);
    this.hemi.groundColor.set(palette.dark ? 0x9a9c96 : 0xe6e6e0);
    this.hemi.intensity = palette.dark ? 1.6 : 1.7;
    this.key.intensity = palette.dark ? 0.95 : 1.0;
    this.rake.intensity = palette.dark ? 1.3 : 1.25;
    this.dirty = true;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  get aspect() {
    return this.width / this.height;
  }

  /**
   * The camera distance at which the note, seen face on, takes at most `wide` of the screen's
   * width and `tall` of its height; `upright` when it is turned on end.
   */
  fitDistance(wide: number, tall: number, upright = false) {
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const across = upright ? H : W;
    const up = upright ? W : H;
    return Math.max(across / wide / (2 * tan * this.aspect), up / tall / (2 * tan));
  }

  /** Puts the note in `pose`. */
  private place(pose: Pose) {
    this.note.rotation.set(pose.rx, pose.ry, pose.rz);
    this.note.updateMatrix();
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const target = new THREE.Vector3(pose.sx * pose.dist * tan * this.aspect, pose.sy * pose.dist * tan, -pose.dist);
    const focus = new THREE.Vector3(pose.fx, pose.fy, 0).applyEuler(this.note.rotation);
    this.note.position.copy(target.sub(focus));
    this.note.updateMatrixWorld();
    this.bendUniform.value = pose.bend;

    // The page behind it. Close, so the shadow stays near; when a turn of the note passes
    // through it nothing shows, because it writes no depth and is drawn first.
    const centre = this.note.position;
    this.catcher.position.set(centre.x, centre.y, centre.z - 0.5);
    this.key.position.set(centre.x - 0.9, centre.y + 1.6, centre.z + 5);
    this.rake.position.set(centre.x - 5, centre.y + 1.6, centre.z + 0.9);
  }

  /** Draws `pose` if anything has changed since the last frame; returns whether it drew. */
  render(pose: Pose) {
    const key = `${pose.rx.toFixed(5)}|${pose.ry.toFixed(5)}|${pose.rz.toFixed(5)}|${pose.fx.toFixed(5)}|${pose.fy.toFixed(5)}|${pose.dist.toFixed(5)}|${pose.sx.toFixed(5)}|${pose.sy.toFixed(5)}|${pose.bend.toFixed(5)}`;
    if (!this.dirty && key === this.last) return false;
    this.last = key;
    this.dirty = false;
    this.place(pose);
    this.renderer.render(this.scene, this.camera);
    return true;
  }

  /**
   * Where the back's clear panel lands on screen in `pose`, in CSS pixels: the sign-in form is
   * laid exactly over it.
   */
  panelRect(pose: Pose) {
    this.place(pose);
    const { left, top, right, bottom } = REGIONS.panel;
    const corners = [
      backFocus(left, top),
      backFocus(right, top),
      backFocus(left, bottom),
      backFocus(right, bottom)
    ].map(({ fx, fy }) => {
      const point = new THREE.Vector3(fx, fy, 0).applyMatrix4(this.note.matrixWorld).project(this.camera);
      return { x: ((point.x + 1) / 2) * this.width, y: ((1 - point.y) / 2) * this.height };
    });
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    this.dirty = true;
    return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  dispose() {
    this.frontMaterial.map?.dispose();
    this.backMaterial.map?.dispose();
    this.frontMaterial.bumpMap?.dispose();
    this.backMaterial.bumpMap?.dispose();
    this.frontMaterial.dispose();
    this.backMaterial.dispose();
    this.front.geometry.dispose();
    this.catcher.geometry.dispose();
    this.catcherMaterial.dispose();
    this.renderer.dispose();
  }
}
