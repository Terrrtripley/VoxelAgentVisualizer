import * as THREE from 'three';

/* =====================================================================
   Voxel build helpers.

   - box()    : a single Mesh, for anything that moves/animates on its own.
   - Voxels   : collects unit cubes, bakes them into ONE InstancedMesh
                (one draw call) with per-instance color + scale.
   All materials are matte MeshLambertMaterial (golden-hour diorama look).
   ===================================================================== */

/* Single animated/precise box. `color` may be a hex number or a THREE.Color. */
export function box(w, h, d, x, y, z, color, opts = {}) {
  const mat = new THREE.MeshLambertMaterial({ color });

  if (opts.emissive != null) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.4;
  }

  const opacity = opts.opacity !== undefined ? opts.opacity : 1;
  if (opts.transparent || opacity < 1) {
    mat.transparent = true;
    mat.opacity = opacity;
    mat.depthWrite = false;
  }

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  return mesh;
}

/* Collects cubes and bakes them into one InstancedMesh (one draw call). */
export class Voxels {
  constructor() {
    this.items = [];
  }

  add(x, y, z, color, sx = 1, sy = sx, sz = sx) {
    this.items.push({ x, y, z, color, sx, sy, sz });
    return this;
  }

  build(parent, opts = {}) {
    const n = this.items.length;
    if (!n) return null;

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });

    if (opts.emissive != null) {
      mat.emissive = new THREE.Color(opts.emissive);
      mat.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.45;
    }

    const opacity = opts.opacity !== undefined ? opts.opacity : 1;
    if (opts.transparent || opacity < 1) {
      mat.transparent = true;
      mat.opacity = opacity;
      mat.depthWrite = false;
    }

    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s3 = new THREE.Vector3();

    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      v.set(it.x, it.y, it.z);
      s3.set(it.sx, it.sy, it.sz);
      m4.compose(v, q, s3);
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, it.color instanceof THREE.Color ? it.color : new THREE.Color(it.color));
    }

    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = opts.receive !== false;
    mesh.frustumCulled = false;
    if (opts.name) mesh.name = opts.name;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    parent.add(mesh);
    return mesh;
  }
}
