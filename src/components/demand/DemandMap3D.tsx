import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DemandData, km } from '../../lib/demandSample';

interface Props { data: DemandData; radiusKm: number; accent: string; className?: string }

// 1 world unit = 100 km. Flat km projection around India's centre; fine at country scale for a visual.
const CENTER = { lat: 22, lng: 80 };
const KX = 111.32 * Math.cos((CENTER.lat * Math.PI) / 180) / 100;
const KZ = 111 / 100;
const project = (lat: number, lng: number) => new THREE.Vector3((lng - CENTER.lng) * KX, 0, -(lat - CENTER.lat) * KZ);
const PLANE_W = 46, PLANE_H = 38, HEAT_PX = 896;
const AMBER = new THREE.Color('#fbbf24');
const DIM = new THREE.Color('#3a3470');

const glowTexture = () => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

/** Interactive 3D demand map. All drawing lives in one effect; radiusKm changes are read per frame, so no scene rebuild. */
const DemandMap3D: React.FC<Props> = ({ data, radiusKm, accent, className }) => {
  const host = useRef<HTMLDivElement>(null);
  const radiusRef = useRef(radiusKm);
  const [failed, setFailed] = useState(false);
  radiusRef.current = radiusKm;

  useEffect(() => {
    const el = host.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch { setFailed(true); return; }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const accentC = new THREE.Color(accent);
    const accentLight = accentC.clone().lerp(new THREE.Color('#ffffff'), 0.35);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y';

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0a0618, 38, 78);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const camHome = new THREE.Vector3(0, 27, 37), camStart = new THREE.Vector3(0, 66, 60);
    camera.position.copy(camStart); camera.lookAt(0, 0, 5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 5);
    controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.06;
    controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.2;
    controls.minAzimuthAngle = -0.9; controls.maxAzimuthAngle = 0.9;
    controls.autoRotate = !reduced; controls.autoRotateSpeed = 0.35;
    renderer.domElement.style.touchAction = 'pan-y';
    let idleAt = 0;
    controls.addEventListener('start', () => { controls.autoRotate = false; });
    controls.addEventListener('end', () => { idleAt = performance.now(); });

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-12, 24, 14); scene.add(sun);

    // ── Ground: grid + heat layer drawn from a canvas ──
    const heatCanvas = document.createElement('canvas'); heatCanvas.width = heatCanvas.height = HEAT_PX;
    const hctx = heatCanvas.getContext('2d')!;
    const heatTex = new THREE.CanvasTexture(heatCanvas); heatTex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_W, PLANE_H), new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);
    const grid = new THREE.GridHelper(PLANE_W, 46, 0x2c2560, 0x1c1747);
    (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.35; grid.scale.z = PLANE_H / PLANE_W;
    grid.position.y = -0.04; scene.add(grid);

    // ── Cells ──
    const n = data.cells.length;
    const pos = data.cells.map(c => project(c.lat, c.lng));
    const dist = data.cells.map(c => km(data.origin.lat, data.origin.lng, c.lat, c.lng));
    const maxShip = Math.max(...data.cells.map(c => c.shippers));
    const cols = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
    cols.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(cols);
    const cur = new Float32Array(n).fill(0.01); // current height, eases toward target
    const tmp = new THREE.Object3D(); const col = new THREE.Color();

    // ── Origin marker, radius disc + rings ──
    const o = project(data.origin.lat, data.origin.lng);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 9, 8).translate(0, 4.5, 0), new THREE.MeshBasicMaterial({ color: accentLight, transparent: true, opacity: 0.55 }));
    beam.position.copy(o); scene.add(beam);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    pin.position.set(o.x, 9, o.z); scene.add(pin);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshBasicMaterial({ color: accentC, transparent: true, opacity: 0.07, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(o.x, 0.01, o.z); scene.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 128), new THREE.MeshBasicMaterial({ color: accentLight, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(o.x, 0.03, o.z); scene.add(ring);
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 128), new THREE.MeshBasicMaterial({ color: accentLight, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    pulse.rotation.x = -Math.PI / 2; pulse.position.set(o.x, 0.03, o.z); scene.add(pulse);

    // ── Lanes with travelling light ──
    const curves = data.lanes.map(l => {
      const a = pos[l.from], b = pos[l.to];
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.y = Math.min(9, a.distanceTo(b) * 0.28);
      return new THREE.QuadraticBezierCurve3(a, mid, b);
    });
    const SEG = 40;
    const laneLines = curves.map(c => {
      const m = new THREE.LineBasicMaterial({ color: accentLight, transparent: true, opacity: 0.1 });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.getPoints(SEG)), m); scene.add(line); return line;
    });
    const laneIn = data.lanes.map(l => Math.min(dist[l.from], dist[l.to]));
    const runnerGeo = new THREE.BufferGeometry(); const rp = new Float32Array(curves.length * 3);
    runnerGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const gTex = glowTexture();
    const runners = new THREE.Points(runnerGeo, new THREE.PointsMaterial({ map: gTex, size: 1.1, color: AMBER, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    runners.frustumCulled = false; scene.add(runners);
    const phase = data.lanes.map((_, i) => (i * 0.37) % 1);
    const speed = data.lanes.map((l, i) => 0.05 + 0.07 * ((i * 53) % 10) / 10 + l.weight * 0.02);

    // ── Heat paint ──
    const drawHeat = (R: number) => {
      hctx.clearRect(0, 0, HEAT_PX, HEAT_PX);
      hctx.globalCompositeOperation = 'lighter';
      const sx = HEAT_PX / PLANE_W, sy = HEAT_PX / PLANE_H;
      const rgb = (c: THREE.Color, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
      for (let i = 0; i < n; i++) {
        const inside = dist[i] <= R, w = data.cells[i].shippers / maxShip;
        const px = (pos[i].x + PLANE_W / 2) * sx, py = (pos[i].z + PLANE_H / 2) * sy;
        const rad = (inside ? 2.4 + w * 3.2 : 1.8 + w * 1.4) * sx;
        const g = hctx.createRadialGradient(px, py, 0, px, py, rad);
        if (inside) { g.addColorStop(0, rgb(AMBER, 0.26 * (0.5 + w))); g.addColorStop(0.4, rgb(accentLight, 0.16)); g.addColorStop(1, rgb(accentC, 0)); }
        else { g.addColorStop(0, rgb(DIM, 0.32)); g.addColorStop(1, rgb(DIM, 0)); }
        hctx.fillStyle = g; hctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
      heatTex.needsUpdate = true;
    };

    // ── Sizing + loop ──
    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      camera.fov = w / h < 1 ? 55 : 38; camera.updateProjectionMatrix();
    };
    resize(); const ro = new ResizeObserver(resize); ro.observe(el);
    let visible = true; const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(el);

    let R = 0, lastDrawn = -1e9, lastColR = -1, movingPrev = true, raf = 0; const t0 = performance.now(); let prev = t0;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) { prev = now; return; }
      const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      const t = (now - t0) / 1000;

      // intro fly-in
      const k = reduced ? 1 : ease(Math.min(1, t / 2.2));
      if (k < 1) camera.position.lerpVectors(camStart, camHome, k);
      if (!reduced && idleAt && now - idleAt > 6000) { controls.autoRotate = true; idleAt = 0; }

      // radius eases toward target
      const target = radiusRef.current;
      R += (target - R) * Math.min(1, dt * 7); if (Math.abs(target - R) < 0.5) R = target;
      const rw = R / 100;
      disc.scale.set(rw, rw, 1); ring.scale.set(rw, rw, 1);
      const p = (t * 0.45) % 1; pulse.scale.set(rw * (0.6 + 0.4 * p), rw * (0.6 + 0.4 * p), 1);
      (pulse.material as THREE.MeshBasicMaterial).opacity = reduced ? 0 : 0.5 * (1 - p);
      pin.position.y = 9 + (reduced ? 0 : Math.sin(t * 2) * 0.18);

      if (Math.abs(R - lastDrawn) > 1) { drawHeat(R); lastDrawn = R; }

      // columns
      let moving = false;
      const dirty = k < 1 || R !== lastColR || movingPrev; lastColR = R;
      for (let i = 0; i < n; i++) {
        const inside = dist[i] <= R, w = data.cells[i].shippers / maxShip;
        const target = inside ? 0.5 + w * 5.2 : 0.12 + w * 0.5;
        const d = target - cur[i]; if (Math.abs(d) > 0.004) { cur[i] += d * Math.min(1, dt * 6); moving = true; }
        const s = inside ? 0.34 : 0.22;
        tmp.position.copy(pos[i]); tmp.scale.set(s, Math.max(0.02, cur[i]), s); tmp.updateMatrix(); cols.setMatrixAt(i, tmp.matrix);
        if (dirty) { col.copy(inside ? accentLight.clone().lerp(AMBER, Math.min(1, w * 1.1)) : DIM); cols.setColorAt(i, col); }
      }
      movingPrev = moving;
      cols.instanceMatrix.needsUpdate = true; if (cols.instanceColor) cols.instanceColor.needsUpdate = true;

      // lanes + runners
      for (let i = 0; i < curves.length; i++) {
        const live = laneIn[i] <= R;
        const m = laneLines[i].material as THREE.LineBasicMaterial;
        m.opacity += ((live ? 0.55 : 0.07) - m.opacity) * Math.min(1, dt * 6);
        phase[i] = (phase[i] + dt * speed[i]) % 1;
        const pt = curves[i].getPoint(reduced ? 0.5 : phase[i]);
        // Hide runners on lanes outside reach by parking them far below the ground.
        rp[i * 3] = pt.x; rp[i * 3 + 1] = live ? pt.y : -50; rp[i * 3 + 2] = pt.z;
      }
      runnerGeo.attributes.position.needsUpdate = true;

      controls.update(); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => x.dispose());
      });
      heatTex.dispose(); gTex.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, [data, accent]);

  return (
    <div ref={host} className={`relative ${className ?? ''}`} role="img" aria-label="3D map of shipper demand around your pickup point">
      {failed && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">3D view needs WebGL, which this browser has turned off.</div>}
    </div>
  );
};

export default DemandMap3D;
