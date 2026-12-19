"use client";

/**
 * Earth Explorer rendering layer.
 *
 * `Globe`  — Three.js equirectangular Earth with day/night terminator shading,
 *            fresnel atmosphere, starfield, graticule, GeoJSON overlays and an
 *            HTML marker layer (accessible, clickable, no raycast required).
 * `FlatMap`— MapLibre GL 2D fallback using a configurable raster provider.
 *
 * Textures are fetched from a CDN; if they cannot be loaded the globe falls
 * back to a procedural shaded sphere and reports the fallback to the UI.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface GlobeMarker {
  id: string;
  name: string;
  lat: number;
  lon: number;
  value?: number;
  secondary?: number;
  illustrative?: boolean;
  /** Short text for the on-globe label; `name` stays the full tooltip. */
  label?: string;
  meta?: Record<string, string | number>;
}

export interface GlobeFocus {
  lat: number;
  lon: number;
  distance?: number;
  key: string;
}

export interface GeoLayer {
  name: string;
  geometry: GeoJSONLike;
}

export interface GeoJSONLike {
  type?: string;
  coordinates?: unknown;
  features?: { geometry?: { type?: string; coordinates?: unknown } }[];
  geometry?: { type?: string; coordinates?: unknown };
}

const TEXTURES: Record<string, { day: string; night: string }> = {
  satellite: {
    day: "https://unpkg.com/three-globe@2.34.0/example/img/earth-blue-marble.jpg",
    night: "https://unpkg.com/three-globe@2.34.0/example/img/earth-night.jpg",
  },
  night: {
    day: "https://unpkg.com/three-globe@2.34.0/example/img/earth-night.jpg",
    night: "https://unpkg.com/three-globe@2.34.0/example/img/earth-night.jpg",
  },
  terrain: {
    day: "https://unpkg.com/three-globe@2.34.0/example/img/earth-topology.png",
    night: "https://unpkg.com/three-globe@2.34.0/example/img/earth-night.jpg",
  },
};

export function latLonToVector3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

export function vectorToLatLon(v: THREE.Vector3): { lat: number; lon: number } {
  const n = v.clone().normalize();
  const lat = 90 - (Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI;
  const lon = ((Math.atan2(n.z, -n.x) * 180) / Math.PI) - 180;
  return { lat, lon: ((lon + 540) % 360) - 180 };
}

interface GlobeProps {
  markers: GlobeMarker[];
  cityMarkers?: GlobeMarker[];
  selectedId?: string | null;
  onSelect?: (marker: GlobeMarker) => void;
  focus?: GlobeFocus | null;
  quality: "low" | "balanced" | "high";
  autoRotate: boolean;
  showGraticule: boolean;
  showAtmosphere: boolean;
  showStars: boolean;
  layer: "satellite" | "terrain" | "night";
  geojson?: GeoLayer[];
  reducedMotion?: boolean;
  onStatus?: (status: { texturesLoaded: boolean; message?: string; fps?: number }) => void;
  colorScale?: { min: number; max: number; label: string; format: (v: number) => string };
}

export function Globe({
  markers,
  cityMarkers = [],
  selectedId,
  onSelect,
  focus,
  quality,
  autoRotate,
  showGraticule,
  showAtmosphere,
  showStars,
  layer,
  geojson = [],
  reducedMotion = false,
  onStatus,
  colorScale,
}: GlobeProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    earth?: THREE.Mesh;
    atmosphere?: THREE.Mesh;
    stars?: THREE.Points;
    graticule?: THREE.LineSegments;
    geoGroup?: THREE.Group;
    markerGroup?: THREE.Group;
    frames: number;
    lastFps: number;
    dirty: boolean;
    animating?: { from: THREE.Vector3; to: THREE.Vector3; start: number; duration: number };
  }>({ frames: 0, lastFps: 0, dirty: true });
  const [labelPositions, setLabelPositions] = useState<{ id: string; x: number; y: number; visible: boolean; label: boolean; marker: GlobeMarker }[]>([]);
  const markersRef = useRef<GlobeMarker[]>([]);
  markersRef.current = useMemo(() => [...cityMarkers, ...markers], [cityMarkers, markers]);
  const cityIdsRef = useRef<Set<string>>(new Set());
  cityIdsRef.current = useMemo(() => new Set(cityMarkers.map((c) => c.id)), [cityMarkers]);
  const selectedRef = useRef<string | null | undefined>(selectedId);
  selectedRef.current = selectedId;

  const segments = quality === "high" ? 96 : quality === "balanced" ? 64 : 40;

  // ---------------------------------------------------------------- init
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const st = stateRef.current;
    let raf = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, mount.clientWidth / Math.max(mount.clientHeight, 1), 0.1, 100);
    camera.position.set(0, 0.6, 3.4);

    const renderer = new THREE.WebGLRenderer({ antialias: quality !== "low", alpha: true, powerPreference: quality === "high" ? "high-performance" : "default" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 2 : quality === "balanced" ? 1.5 : 1));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.45;
    controls.zoomSpeed = 0.7;
    controls.enablePan = false;
    controls.minDistance = 1.25;
    controls.maxDistance = 9;
    controls.autoRotate = autoRotate && !reducedMotion;
    controls.autoRotateSpeed = 0.28;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.35);
    sun.position.set(5, 2.5, 3);
    scene.add(sun);

    // Earth
    const geometry = new THREE.SphereGeometry(1, segments, segments);
    const fallbackMaterial = new THREE.MeshPhongMaterial({ color: 0x16324a, emissive: 0x06131f, shininess: 12, specular: 0x2a4a63 });
    const earth = new THREE.Mesh(geometry, fallbackMaterial as THREE.Material);
    scene.add(earth);

    const uniforms = {
      dayMap: { value: null as THREE.Texture | null },
      nightMap: { value: null as THREE.Texture | null },
      sunDir: { value: new THREE.Vector3(0.72, 0.28, 0.63).normalize() },
    };
    const shaderMaterial = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vView = normalize(cameraPosition - world.xyz);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        uniform sampler2D dayMap;
        uniform sampler2D nightMap;
        uniform vec3 sunDir;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vec3 day = texture2D(dayMap, vUv).rgb;
          vec3 night = texture2D(nightMap, vUv).rgb;
          float d = dot(normalize(vNormal), normalize(sunDir));
          float dayMix = smoothstep(-0.18, 0.28, d);
          vec3 col = mix(night * 1.85, day * (0.55 + 0.75 * max(d, 0.0)), dayMix);
          float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.6);
          col += vec3(0.24, 0.52, 0.68) * rim * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    const urls = TEXTURES[layer] ?? TEXTURES.satellite;
    let loaded = 0;
    const onTextureLoad = () => {
      loaded++;
      if (loaded === 2 && uniforms.dayMap.value && uniforms.nightMap.value) {
        earth.material = shaderMaterial;
        fallbackMaterial.dispose();
        st.dirty = true;
        onStatus?.({ texturesLoaded: true });
      }
    };
    const onTextureError = () => {
      onStatus?.({ texturesLoaded: false, message: "Map textures could not be loaded from the CDN — rendering the procedural shaded globe instead." });
    };
    loader.load(urls.day, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = quality === "high" ? 8 : 2;
      uniforms.dayMap.value = t;
      onTextureLoad();
    }, undefined, onTextureError);
    loader.load(urls.night, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      uniforms.nightMap.value = t;
      onTextureLoad();
    }, undefined, onTextureError);

    // Atmosphere
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.055, segments, segments),
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader: `varying vec3 vNormal; varying vec3 vView;
          void main(){ vec4 world = modelMatrix * vec4(position,1.0); vNormal = normalize(mat3(modelMatrix)*normal); vView = normalize(cameraPosition - world.xyz); gl_Position = projectionMatrix * viewMatrix * world; }`,
        fragmentShader: `varying vec3 vNormal; varying vec3 vView;
          void main(){ float intensity = pow(0.72 - dot(vNormal, vView), 3.2); gl_FragColor = vec4(0.32, 0.72, 0.86, 1.0) * intensity * 1.15; }`,
      }),
    );
    atmosphere.visible = showAtmosphere;
    scene.add(atmosphere);

    // Stars
    const starGeo = new THREE.BufferGeometry();
    const starCount = quality === "low" ? 700 : quality === "balanced" ? 1800 : 3200;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe9ff, size: 0.055, sizeAttenuation: true, transparent: true, opacity: 0.85 }));
    stars.visible = showStars;
    scene.add(stars);

    // Graticule
    const gratPoints: number[] = [];
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 4) {
        const a = latLonToVector3(lat, lon, 1.002);
        const b = latLonToVector3(lat, lon + 4, 1.002);
        gratPoints.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -90; lat < 90; lat += 4) {
        const a = latLonToVector3(lat, lon, 1.002);
        const b = latLonToVector3(lat + 4, lon, 1.002);
        gratPoints.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    const gratGeo = new THREE.BufferGeometry();
    gratGeo.setAttribute("position", new THREE.Float32BufferAttribute(gratPoints, 3));
    const graticule = new THREE.LineSegments(gratGeo, new THREE.LineBasicMaterial({ color: 0x7fd8e8, transparent: true, opacity: 0.14 }));
    graticule.visible = showGraticule;
    scene.add(graticule);

    const markerGroup = new THREE.Group();
    scene.add(markerGroup);
    const geoGroup = new THREE.Group();
    scene.add(geoGroup);

    st.renderer = renderer;
    st.scene = scene;
    st.camera = camera;
    st.controls = controls;
    st.earth = earth;
    st.atmosphere = atmosphere;
    st.stars = stars;
    st.graticule = graticule;
    st.markerGroup = markerGroup;
    st.geoGroup = geoGroup;

    controls.addEventListener("change", () => {
      st.dirty = true;
    });

    let last = performance.now();
    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = now - last;

      if (st.animating) {
        const t = Math.min(1, (now - st.animating.start) / st.animating.duration);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const from = st.animating.from.clone().normalize();
        const to = st.animating.to.clone().normalize();
        const dir = from.clone().lerp(to, eased).normalize();
        const radius = st.animating.from.length() + (st.animating.to.length() - st.animating.from.length()) * eased;
        camera.position.copy(dir.multiplyScalar(radius));
        camera.lookAt(0, 0, 0);
        st.dirty = true;
        if (t >= 1) st.animating = undefined;
      }

      controls.update();

      st.frames++;
      if (dt > 1000) {
        st.lastFps = Math.round((st.frames * 1000) / dt);
        st.frames = 0;
        last = now;
        onStatus?.({ texturesLoaded: uniforms.dayMap.value !== null, fps: st.lastFps });
      }

      if (!reducedMotion || st.dirty || controls.autoRotate) {
        renderer.render(scene, camera);
        updateLabels();
        st.dirty = false;
      }
    };

    const updateLabels = () => {
      const mount2 = mountRef.current;
      if (!mount2) return;
      const w = mount2.clientWidth;
      const h = mount2.clientHeight;
      const next: { id: string; x: number; y: number; visible: boolean; label: boolean; marker: GlobeMarker }[] = [];
      for (const m of markersRef.current) {
        const pos = latLonToVector3(m.lat, m.lon, 1.012).project(camera);
        const worldPos = latLonToVector3(m.lat, m.lon, 1.012);
        const facing = worldPos.normalize().dot(camera.position.clone().normalize());
        next.push({
          id: m.id,
          x: (pos.x * 0.5 + 0.5) * w,
          y: (-pos.y * 0.5 + 0.5) * h,
          visible: facing > 0.16 && pos.z < 1,
          label: false,
          marker: m,
        });
      }
      // Declutter. Only the selected marker and verified cities are labelled, in
      // priority order, and a label is skipped when it would collide with one
      // already placed. Neighbourhood markers share a few pixels at globe scale,
      // so they stay as dots until one is selected.
      const selected = selectedRef.current;
      const order = [...next].sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
      const placed: [number, number, number, number][] = [];
      for (const item of order) {
        if (!item.visible || !(item.id === selected || cityIdsRef.current.has(item.id))) continue;
        const text = item.marker.label ?? item.marker.name;
        const half = (text.length * 5.8 + 18) / 2;
        const box: [number, number, number, number] = [item.x - half, item.y + 4, item.x + half, item.y + 28];
        const clash = placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
        if (clash && item.id !== selected) continue;
        item.label = true;
        placed.push(box);
      }
      setLabelPositions(next);
    };

    tick();

    const ro = new ResizeObserver(() => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      st.dirty = true;
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, layer, segments]);

  // ------------------------------------------------------- reactive props
  useEffect(() => {
    const st = stateRef.current;
    if (st.atmosphere) st.atmosphere.visible = showAtmosphere;
    if (st.stars) st.stars.visible = showStars;
    if (st.graticule) st.graticule.visible = showGraticule;
    if (st.controls) st.controls.autoRotate = autoRotate && !reducedMotion;
    st.dirty = true;
  }, [showAtmosphere, showStars, showGraticule, autoRotate, reducedMotion]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st.geoGroup) return;
    const group = st.geoGroup;
    while (group.children.length) {
      const child = group.children[0] as THREE.LineSegments;
      group.remove(child);
      child.geometry?.dispose();
      (child.material as THREE.Material)?.dispose();
    }
    for (const layerItem of geojson) {
      const rings = extractRings(layerItem.geometry);
      for (const ring of rings) {
        const pts: number[] = [];
        for (let i = 0; i < ring.length - 1; i++) {
          const a = latLonToVector3(ring[i][1], ring[i][0], 1.004);
          const b = latLonToVector3(ring[i + 1][1], ring[i + 1][0], 1.004);
          pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
        if (!pts.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe8b48c, transparent: true, opacity: 0.9 })));
      }
    }
    st.dirty = true;
  }, [geojson]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st.camera || !focus) return;
    const distance = Math.max(1.35, Math.min(8, focus.distance ?? 2.1));
    const target = latLonToVector3(focus.lat, focus.lon, distance);
    st.animating = { from: st.camera.position.clone(), to: target, start: performance.now(), duration: reducedMotion ? 1 : 1300 };
    st.dirty = true;
  }, [focus, reducedMotion]);

  const maxValue = Math.max(...markers.map((m) => m.value ?? 0), 1);
  const minValue = Math.min(...markers.filter((m) => typeof m.value === "number").map((m) => m.value as number), 0);

  const colorFor = (m: GlobeMarker) => {
    if (m.id === selectedId) return "var(--copper)";
    if (typeof m.value !== "number" || !colorScale) return m.illustrative ? "rgba(94,234,212,0.9)" : "rgba(217,144,95,0.95)";
    const t = Math.max(0, Math.min(1, (m.value - colorScale.min) / Math.max(colorScale.max - colorScale.min, 1)));
    return `hsl(${172 - t * 148} 72% ${46 + t * 12}%)`;
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mountRef} className="absolute inset-0" />
      <div ref={labelRef} className="pointer-events-none absolute inset-0">
        {labelPositions.map((lp) => {
          const isCity = cityMarkers.some((c) => c.id === lp.marker.id);
          const size = isCity ? 6 : 7 + ((lp.marker.value ?? 0) / maxValue) * 12;
          return (
            <button
              key={lp.id}
              type="button"
              onClick={() => onSelect?.(lp.marker)}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-200"
              style={{ left: lp.x, top: lp.y, opacity: lp.visible ? 1 : 0, pointerEvents: lp.visible ? "auto" : "none" }}
              title={`${lp.marker.name}${typeof lp.marker.value === "number" && colorScale ? ` — ${colorScale.label}: ${colorScale.format(lp.marker.value)}` : ""}`}
            >
              <span className="relative flex items-center justify-center">
                <span
                  className="rounded-full"
                  style={{
                    width: size,
                    height: size,
                    background: colorFor(lp.marker),
                    boxShadow: `0 0 0 1px rgba(6,12,20,0.65), 0 0 ${lp.marker.id === selectedId ? 18 : 10}px ${colorFor(lp.marker)}`,
                    border: lp.marker.illustrative ? "1px dashed rgba(255,255,255,0.55)" : undefined,
                  }}
                />
                {lp.marker.id === selectedId ? <span className="pulse-dot absolute h-6 w-6 rounded-full border border-[var(--copper)]" /> : null}
              </span>
              {lp.visible && lp.label ? (
                <span className="glass absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-md px-1.5 py-0.5 text-caption font-medium text-[var(--text)]">
                  {lp.marker.label ?? lp.marker.name}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1 text-caption text-[var(--text-dim)]">
        {colorScale ? (
          <div className="glass pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5">
            <span>{colorScale.format(colorScale.min)}</span>
            <span className="h-1.5 w-24 rounded-full" style={{ background: "linear-gradient(90deg, hsl(172 72% 46%), hsl(90 72% 52%), hsl(24 72% 58%))" }} />
            <span>{colorScale.format(colorScale.max)}</span>
            <span className="ml-1 text-[var(--text-muted)]">{colorScale.label}</span>
          </div>
        ) : null}
        <span className="glass pointer-events-auto w-fit rounded-full px-3 py-1">drag to rotate · scroll to zoom · click a marker</span>
      </div>
    </div>
  );
}

function extractRings(geometry: GeoJSONLike): number[][][] {
  const out: number[][][] = [];
  const walk = (coords: unknown, type?: string) => {
    if (!coords) return;
    if (type === "Polygon") {
      (coords as number[][][]).forEach((ring) => out.push(ring));
    } else if (type === "MultiPolygon") {
      (coords as number[][][][]).forEach((poly) => poly.forEach((ring) => out.push(ring)));
    } else if (type === "LineString") {
      out.push(coords as number[][]);
    } else if (type === "MultiLineString") {
      (coords as number[][][]).forEach((l) => out.push(l));
    } else if (Array.isArray(coords)) {
      (coords as unknown[]).forEach((c) => walk(c));
    }
  };
  if (geometry?.features?.length) {
    geometry.features.forEach((f) => walk(f.geometry?.coordinates, f.geometry?.type));
  } else if (geometry?.geometry) {
    walk(geometry.geometry.coordinates, geometry.geometry.type);
  } else {
    walk(geometry?.coordinates, geometry?.type);
  }
  return out.filter((r) => Array.isArray(r) && r.length > 1);
}

/** 2D fallback / flat-map mode with a configurable raster tile provider. */
export function FlatMap({
  markers,
  selectedId,
  onSelect,
  center,
  zoom,
  provider,
  geojson = [],
}: {
  markers: GlobeMarker[];
  selectedId?: string | null;
  onSelect?: (m: GlobeMarker) => void;
  center: { lat: number; lon: number };
  zoom: number;
  provider: string;
  geojson?: GeoLayer[];
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const mount = mountRef.current;
    if (!mount) return;
    (async () => {
      try {
        const mod = await import("maplibre-gl");
        await import("maplibre-gl/dist/maplibre-gl.css");
        if (cancelled || !mountRef.current) return;
        const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
        const map = new maplibregl.Map({
          container: mountRef.current,
          style: {
            version: 8,
            sources: {
              raster: { type: "raster", tiles: [provider], tileSize: 256, attribution: "© OpenStreetMap contributors — configure your own provider in Settings" },
            },
            layers: [{ id: "raster", type: "raster", source: "raster" }],
          },
          center: [center.lon, center.lat],
          zoom,
          attributionControl: { compact: true },
        });
        mapRef.current = map;
        map.on("load", () => {
          const features = geojson.flatMap((l) => extractRings(l.geometry).map((ring) => ({ type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [ring] }, properties: { name: l.name } })));
          if (features.length) {
            map.addSource("geo", { type: "geojson", data: { type: "FeatureCollection", features } });
            map.addLayer({ id: "geo-fill", type: "fill", source: "geo", paint: { "fill-color": "#d9905f", "fill-opacity": 0.18 } });
            map.addLayer({ id: "geo-line", type: "line", source: "geo", paint: { "line-color": "#e8b48c", "line-width": 1.6 } });
          }
        });
        map.on("error", (e: { error?: { message?: string } }) => setError(e?.error?.message ?? "Map provider error"));
      } catch (err) {
        setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      const map = mapRef.current as { remove?: () => void } | null;
      map?.remove?.();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  useEffect(() => {
    const map = mapRef.current as { setMarkers?: unknown; jumpTo?: (o: { center: [number, number]; zoom: number }) => void } | null;
    map?.jumpTo?.({ center: [center.lon, center.lat], zoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lon, zoom]);

  const value = Math.max(...markers.map((m) => m.value ?? 0), 1);

  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="absolute inset-0 rounded-[var(--radius)] overflow-hidden" />
      {error ? (
        <div className="glass-strong absolute inset-x-4 bottom-4 rounded-xl px-4 py-3 text-small text-[var(--text-muted)]">
          <p className="font-semibold text-[var(--warning)]">Flat map unavailable</p>
          <p className="mt-1">{error}. Configure a tile provider URL in Settings → Map providers, or return to globe mode.</p>
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-0">
        {markers.map((m) => (
          <span key={m.id} className="sr-only">
            {m.name} {m.value}
          </span>
        ))}
      </div>
      <div className="absolute left-3 top-3 flex flex-col gap-1">
        {markers.slice(0, 8).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelect?.(m)}
            className={`glass pointer-events-auto flex items-center gap-2 rounded-full px-2.5 py-1 text-caption transition-colors ${m.id === selectedId ? "text-[var(--copper)]" : "text-[var(--text-muted)]"}`}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.id === selectedId ? "var(--copper)" : "var(--accent)" }} />
            {m.name}
            <span className="mono text-[var(--text-dim)]">{Math.round(((m.value ?? 0) / value) * 100)}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}
