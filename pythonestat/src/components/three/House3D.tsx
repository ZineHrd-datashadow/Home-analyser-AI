"use client";

/**
 * 3D House Studio — procedural architectural representation.
 *
 * Geometry is derived from real Ames feature values (living area, floor split,
 * house style, roof style, garage capacity/area, porch & deck surfaces, pool,
 * fence, room counts, exterior material and quality). It is an *approximate
 * visualization*, not a reconstruction of an actual property: the Kaggle
 * dataset contains no plans, elevations or coordinates, and the UI says so.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { AmesRow } from "@/lib/types";

export interface HouseParams {
  label?: string;
  grLivArea: number;
  firstFlr: number;
  secondFlr: number;
  totalBsmt: number;
  houseStyle: string;
  roofStyle: string;
  garageType: string;
  garageCars: number;
  garageArea: number;
  openPorch: number;
  enclosedPorch: number;
  woodDeck: number;
  screenPorch: number;
  threeSsnPorch: number;
  poolArea: number;
  fence: string | null;
  overallQual: number;
  exterior1st: string;
  exterQual: string;
  yearBuilt: number;
  totRms: number;
  bedrooms: number;
  fireplaces: number;
  lotArea: number;
  price?: number | null;
}

const SQFT_TO_M2 = 0.092903;
const n = (v: string | number | null | undefined, d = 0) => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return d;
};
const s = (v: string | number | null | undefined, d: string) => (v === null || v === undefined || v === "" ? d : String(v));

export function houseParamsFromRow(row: AmesRow): HouseParams {
  const grLiv = n(row.GrLivArea, 1500);
  const first = n(row["1stFlrSF"], grLiv);
  const second = n(row["2ndFlrSF"], Math.max(0, grLiv - first));
  return {
    grLivArea: grLiv,
    firstFlr: first,
    secondFlr: second,
    totalBsmt: n(row.TotalBsmtSF, 0),
    houseStyle: s(row.HouseStyle, "1Story"),
    roofStyle: s(row.RoofStyle, "Gable"),
    garageType: s(row.GarageType, "NA"),
    garageCars: n(row.GarageCars, 0),
    garageArea: n(row.GarageArea, 0),
    openPorch: n(row.OpenPorchSF, 0),
    enclosedPorch: n(row.EnclosedPorch, 0),
    woodDeck: n(row.WoodDeckSF, 0),
    screenPorch: n(row.ScreenPorch, 0),
    threeSsnPorch: n(row["3SsnPorch"], 0),
    poolArea: n(row.PoolArea, 0),
    fence: row.Fence === null || row.Fence === undefined ? null : String(row.Fence),
    overallQual: n(row.OverallQual, 5),
    exterior1st: s(row.Exterior1st, "VinylSd"),
    exterQual: s(row.ExterQual, "TA"),
    yearBuilt: n(row.YearBuilt, 1980),
    totRms: n(row.TotRmsAbvGrd, 6),
    bedrooms: n(row.BedroomAbvGr, 3),
    fireplaces: n(row.Fireplaces, 0),
    lotArea: n(row.LotArea, 9000),
    price: typeof row.SalePrice === "number" ? row.SalePrice : null,
  };
}

/** Which Ames feature each rendered component is linked to (for XAI linkage). */
export const PART_FEATURES: Record<string, { feature: string; label: string }> = {
  body: { feature: "GrLivArea", label: "Above-grade living area" },
  secondFloor: { feature: "2ndFlrSF", label: "Second floor area" },
  foundation: { feature: "TotalBsmtSF", label: "Basement area" },
  roof: { feature: "RoofStyle", label: "Roof style" },
  garage: { feature: "GarageArea", label: "Garage area" },
  garageDoor: { feature: "GarageCars", label: "Garage car capacity" },
  porch: { feature: "OpenPorchSF", label: "Open porch area" },
  enclosedPorch: { feature: "EnclosedPorch", label: "Enclosed porch area" },
  deck: { feature: "WoodDeckSF", label: "Wood deck area" },
  pool: { feature: "PoolArea", label: "Pool area" },
  fence: { feature: "Fence", label: "Fence" },
  windows: { feature: "TotRmsAbvGrd", label: "Rooms above grade" },
  chimney: { feature: "Fireplaces", label: "Fireplaces" },
  cladding: { feature: "Exterior1st", label: "Exterior material" },
  lot: { feature: "LotArea", label: "Lot area" },
  door: { feature: "OverallQual", label: "Overall quality" },
};

const CLADDING: Record<string, { color: number; roughness: number; metalness: number }> = {
  VinylSd: { color: 0xcfd8dc, roughness: 0.62, metalness: 0.04 },
  HdBoard: { color: 0xd8c9b0, roughness: 0.78, metalness: 0.02 },
  MetalSd: { color: 0x9fb2bd, roughness: 0.38, metalness: 0.55 },
  "Wd Sdng": { color: 0xa9743f, roughness: 0.82, metalness: 0.02 },
  WdShing: { color: 0x8d5f36, roughness: 0.88, metalness: 0.01 },
  Plywood: { color: 0xc3a273, roughness: 0.85, metalness: 0.02 },
  CemntBd: { color: 0xbfc4c2, roughness: 0.7, metalness: 0.05 },
  BrkFace: { color: 0x9c4b3a, roughness: 0.72, metalness: 0.04 },
  Brick: { color: 0x9c4b3a, roughness: 0.72, metalness: 0.04 },
  Stucco: { color: 0xe6ddca, roughness: 0.9, metalness: 0.01 },
  AsbShng: { color: 0xa8b5a2, roughness: 0.8, metalness: 0.03 },
  Stone: { color: 0x8f8a80, roughness: 0.95, metalness: 0.02 },
  ImStucco: { color: 0xded6c6, roughness: 0.85, metalness: 0.02 },
  CBlock: { color: 0x9a9a94, roughness: 0.9, metalness: 0.02 },
  AsphShn: { color: 0x6f6a66, roughness: 0.95, metalness: 0.01 },
};

export type CameraView = "iso" | "front" | "side" | "rear" | "roof" | "bird";

interface House3DProps {
  params: HouseParams;
  quality: "low" | "balanced" | "high";
  view?: CameraView;
  autoRotate?: boolean;
  reducedMotion?: boolean;
  wireframe?: boolean;
  showFoundation?: boolean;
  showSite?: boolean;
  transparentRoof?: boolean;
  materialMode?: "realistic" | "clay" | "blueprint";
  onSelectPart?: (part: string, feature: string, label: string) => void;
  selectedPart?: string | null;
  onReady?: (info: { width: number; depth: number; height: number; stories: number; volumeM3: number }) => void;
  height?: number;
}

function roofGeometry(style: string, width: number, depth: number, height: number): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const push = (verts: number[][], idx: number[][]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts.flat(), 3));
    geo.setIndex(idx.flat());
    geo.computeVertexNormals();
    return geo;
  };

  if (style === "Flat") {
    const g = new THREE.BoxGeometry(width + 0.35, Math.max(0.16, height * 0.22), depth + 0.35);
    g.translate(0, Math.max(0.08, height * 0.11), 0);
    return g;
  }
  if (style === "Shed") {
    return push(
      [
        [-hw, 0, -hd], [hw, 0, -hd], [hw, height, hd], [-hw, height, hd], [-hw, 0, hd], [hw, 0, hd],
      ],
      [[0, 1, 2], [0, 2, 3], [0, 4, 1], [1, 4, 5], [1, 5, 2], [3, 2, 5], [3, 5, 4]],
    );
  }
  if (style === "Hip" || style === "Mansard") {
    const inset = style === "Mansard" ? 0.18 : 0.42;
    const rw = hw * inset;
    const rd = hd * inset;
    return push(
      [
        [-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd],
        [-rw, height, -rd], [rw, height, -rd], [rw, height, rd], [-rw, height, rd],
      ],
      [[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7], [4, 5, 6], [4, 6, 7], [0, 2, 1], [0, 3, 2]],
    );
  }
  if (style === "Gambrel") {
    const mid = height * 0.55;
    const out = hw * 0.62;
    return push(
      [
        [-hw, 0, -hd], [-out, mid, -hd], [0, height, -hd], [out, mid, -hd], [hw, 0, -hd],
        [-hw, 0, hd], [-out, mid, hd], [0, height, hd], [out, mid, hd], [hw, 0, hd],
      ],
      [
        [0, 5, 6], [0, 6, 1], [1, 6, 7], [1, 7, 2], [2, 7, 8], [2, 8, 3], [3, 8, 9], [3, 9, 4],
        [0, 1, 2], [0, 2, 3], [0, 3, 4], [5, 9, 8], [5, 8, 7], [5, 7, 6],
      ],
    );
  }
  // Default: Gable — ridge runs along the depth axis.
  return push(
    [
      [-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [0, height, -hd], [0, height, hd],
    ],
    [[0, 1, 4], [1, 2, 5], [1, 5, 4], [2, 3, 5], [3, 0, 4], [3, 4, 5], [0, 2, 1], [0, 3, 2]],
  );
}

export function House3D({
  params,
  quality,
  view = "iso",
  autoRotate = false,
  reducedMotion = false,
  wireframe = false,
  showFoundation = true,
  showSite = true,
  transparentRoof = false,
  materialMode = "realistic",
  onSelectPart,
  selectedPart,
  onReady,
  height = 420,
}: House3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{ renderer?: THREE.WebGLRenderer; scene?: THREE.Scene; camera?: THREE.PerspectiveCamera; controls?: OrbitControls; dirty: boolean; frames: number; last: number }>({
    dirty: true,
    frames: 0,
    last: performance.now(),
  });
  const [hovered, setHovered] = useState<string | null>(null);

  const dims = useMemo(() => {
    const style = params.houseStyle;
    const stories = style.startsWith("2") ? (style.includes("2.5") ? 2.5 : 2) : style.startsWith("1.5") ? 1.5 : 1;
    const firstM2 = Math.max(28, params.firstFlr * SQFT_TO_M2);
    const secondM2 = Math.max(0, params.secondFlr * SQFT_TO_M2);
    const aspect = 1.5;
    const width = Math.sqrt(firstM2 * aspect);
    const depth = firstM2 / width;
    const floorH = 2.55 + Math.max(0, (params.overallQual - 5) * 0.07);
    const bodyH = floorH * Math.min(stories, 2);
    const roofH = Math.max(1.1, Math.min(3.4, width * 0.24 + (params.overallQual - 5) * 0.05));
    const garageW = params.garageCars > 0 ? Math.max(3, Math.min(8.4, params.garageCars * 2.9)) : 0;
    const garageD = garageW ? Math.max(4, (params.garageArea * SQFT_TO_M2) / garageW) : 0;
    const lotM = Math.sqrt(Math.max(180, params.lotArea * SQFT_TO_M2));
    return { stories, width, depth, floorH, bodyH, roofH, garageW, garageD, secondM2, lotM: Math.min(lotM, 42) };
  }, [params]);

  useEffect(() => {
    onReady?.({ width: dims.width, depth: dims.depth, height: dims.bodyH + dims.roofH, stories: Math.ceil(dims.stories), volumeM3: dims.width * dims.depth * dims.bodyH });
  }, [dims, onReady]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const st = stateRef.current;
    let raf = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, mount.clientWidth / Math.max(mount.clientHeight, 1), 0.1, 400);
    const renderer = new THREE.WebGLRenderer({ antialias: quality !== "low", alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 2 : 1.4));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = quality !== "low";
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 6;
    controls.maxDistance = 90;
    controls.maxPolarAngle = Math.PI / 2.02;
    controls.target.set(0, dims.bodyH * 0.42, 0);
    controls.autoRotate = autoRotate && !reducedMotion;
    controls.autoRotateSpeed = 0.9;
    controls.addEventListener("change", () => (st.dirty = true));

    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2b3038, quality === "high" ? 0.75 : 0.9));
    const sun = new THREE.DirectionalLight(0xfff2dd, quality === "high" ? 1.5 : 1.15);
    sun.position.set(14, 20, 12);
    sun.castShadow = quality !== "low";
    sun.shadow.mapSize.set(quality === "high" ? 2048 : 1024, quality === "high" ? 2048 : 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x9fd8ff, 0.35);
    fill.position.set(-12, 8, -10);
    scene.add(fill);

    const house = new THREE.Group();
    scene.add(house);
    const site = new THREE.Group();
    site.visible = showSite;
    scene.add(site);

    const clay = materialMode === "clay";
    const blueprint = materialMode === "blueprint";
    const cladding = CLADDING[params.exterior1st] ?? CLADDING.VinylSd;
    const qualityFactor = Math.max(0, Math.min(1, (params.overallQual - 1) / 9));
    const wallColor = blueprint ? 0x1d3f6e : clay ? 0xd9d2c7 : cladding.color;
    const wallRough = blueprint ? 0.9 : clay ? 0.95 : Math.max(0.3, cladding.roughness - qualityFactor * 0.18 - (params.exterQual === "Ex" ? 0.08 : 0));
    const wallMetal = blueprint ? 0 : clay ? 0 : cladding.metalness;
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: wallRough, metalness: wallMetal, wireframe, flatShading: blueprint });
    const roofMat = new THREE.MeshStandardMaterial({
      color: blueprint ? 0x2c5f9e : clay ? 0xbfb6a8 : params.overallQual >= 8 ? 0x3b3f46 : 0x54443c,
      roughness: blueprint ? 0.85 : 0.72,
      metalness: blueprint ? 0.05 : 0.12,
      transparent: transparentRoof,
      opacity: transparentRoof ? 0.28 : 1,
      wireframe,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: blueprint ? 0x8fc7ff : clay ? 0xf2ece2 : 0xf4f1ea, roughness: 0.55, metalness: 0.05, wireframe });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: blueprint ? 0x63b3ff : 0x9fd7ff,
      roughness: 0.08,
      metalness: 0.1,
      transmission: blueprint ? 0 : 0.55,
      transparent: true,
      opacity: blueprint ? 0.55 : 0.72,
      emissive: blueprint ? 0x0a2a55 : 0x1d3b52,
      emissiveIntensity: 0.35,
      wireframe,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: blueprint ? 0x35618f : clay ? 0xc9bda9 : 0x8a6a48, roughness: 0.85, wireframe });
    const concreteMat = new THREE.MeshStandardMaterial({ color: blueprint ? 0x2a4f7d : 0x9a9a95, roughness: 0.95, wireframe });

    const add = (mesh: THREE.Mesh, part: string) => {
      mesh.castShadow = quality !== "low";
      mesh.receiveShadow = quality !== "low";
      mesh.userData.part = part;
      const info = PART_FEATURES[part];
      if (info) mesh.userData.feature = info.feature;
      house.add(mesh);
      return mesh;
    };

    // --- site -------------------------------------------------------------
    const ground = new THREE.Mesh(new THREE.CircleGeometry(Math.max(dims.lotM * 0.72, 14), quality === "high" ? 72 : 40), new THREE.MeshStandardMaterial({ color: blueprint ? 0x12283f : 0x3d5a3a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = quality !== "low";
    site.add(ground);

    const driveway = new THREE.Mesh(new THREE.BoxGeometry(Math.max(2.6, dims.garageW * 0.85), 0.06, Math.max(6, dims.lotM * 0.42)), new THREE.MeshStandardMaterial({ color: blueprint ? 0x1b3a5c : 0x6d6a66, roughness: 0.95 }));
    driveway.position.set(dims.width / 2 + dims.garageW / 2, 0.03, dims.depth / 2 + dims.lotM * 0.2);
    driveway.receiveShadow = true;
    site.add(driveway);

    const walkway = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, Math.max(4, dims.lotM * 0.28)), new THREE.MeshStandardMaterial({ color: blueprint ? 0x1b3a5c : 0x8d8a84, roughness: 0.95 }));
    walkway.position.set(0, 0.03, dims.depth / 2 + dims.lotM * 0.14);
    site.add(walkway);

    const treeCount = quality === "low" ? 0 : Math.min(quality === "high" ? 7 : 4, Math.round(1 + params.lotArea / 14000 + qualityFactor * 2));
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / Math.max(treeCount, 1)) * Math.PI * 2 + 0.6;
      const r = dims.lotM * (0.42 + ((i * 37) % 17) / 60);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.5, 6), woodMat);
      trunk.position.set(Math.cos(angle) * r, 0.75, Math.sin(angle) * r);
      site.add(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.05 + (i % 3) * 0.22, 2.6 + (i % 2) * 0.7, 7), new THREE.MeshStandardMaterial({ color: blueprint ? 0x2f6fa8 : 0x2f5d3a, roughness: 1 }));
      crown.position.set(Math.cos(angle) * r, 2.5, Math.sin(angle) * r);
      crown.castShadow = quality === "high";
      site.add(crown);
    }

    if (params.fence && params.fence !== "NA" && params.fence !== "null") {
      const perim = dims.lotM * 0.62;
      const fenceMat = new THREE.MeshStandardMaterial({ color: blueprint ? 0x4d86c6 : 0xa08a6c, roughness: 0.9, wireframe });
      for (const [sx, sz, len, rot] of [[0, -perim, perim * 2, 0], [0, perim, perim * 2, 0], [-perim, 0, perim * 2, Math.PI / 2], [perim, 0, perim * 2, Math.PI / 2]] as [number, number, number, number][]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 1.05, 0.09), fenceMat);
        rail.position.set(sx, 0.55, sz);
        rail.rotation.y = rot;
        site.add(rail);
      }
      const fenceMarker = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.3, 0.3), fenceMat);
      fenceMarker.position.set(-perim, 0.65, -perim);
      fenceMarker.userData.part = "fence";
      fenceMarker.userData.feature = PART_FEATURES.fence.feature;
      site.add(fenceMarker);
    }

    // --- foundation / basement -------------------------------------------
    if (showFoundation && params.totalBsmt > 0) {
      const bsmtDepth = Math.min(2.4, Math.max(0.8, (params.totalBsmt * SQFT_TO_M2) / (dims.width * dims.depth) * 2.4));
      const f = new THREE.Mesh(new THREE.BoxGeometry(dims.width * 1.01, bsmtDepth, dims.depth * 1.01), concreteMat);
      f.position.y = -bsmtDepth / 2 + 0.06;
      f.userData.part = "foundation";
      f.userData.feature = PART_FEATURES.foundation.feature;
      f.receiveShadow = true;
      house.add(f);
    }

    // --- main body --------------------------------------------------------
    const firstH = dims.floorH * (dims.stories >= 2 ? 1 : dims.stories === 1.5 ? 1 : 1);
    const body = new THREE.Mesh(new THREE.BoxGeometry(dims.width, firstH, dims.depth), wallMat);
    body.position.y = firstH / 2;
    add(body, "body");

    let topY = firstH;
    if (dims.stories >= 2) {
      const secondScale = dims.stories === 2.5 ? 0.72 : Math.min(1, Math.max(0.45, (dims.secondM2 || firstH * dims.width * dims.depth * 0.5) / Math.max(1, params.firstFlr * SQFT_TO_M2)));
      const secondH = dims.floorH * (dims.stories === 2.5 ? 0.78 : 1);
      const second = new THREE.Mesh(new THREE.BoxGeometry(dims.width * secondScale, secondH, dims.depth * secondScale), wallMat);
      second.position.y = firstH + secondH / 2;
      add(second, "secondFloor");
      topY = firstH + secondH;
    } else if (dims.stories === 1.5) {
      const atticH = dims.floorH * 0.55;
      const attic = new THREE.Mesh(new THREE.BoxGeometry(dims.width * 0.72, atticH, dims.depth * 0.72), wallMat);
      attic.position.y = firstH + atticH / 2;
      add(attic, "secondFloor");
      topY = firstH + atticH;
    }

    // --- roof -------------------------------------------------------------
    const roofOver = 0.5;
    const roofGeo = roofGeometry(params.roofStyle, dims.width + roofOver, dims.depth + roofOver, dims.roofH);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = topY;
    add(roof, "roof");

    const ridgeTrim = new THREE.Mesh(new THREE.BoxGeometry(dims.width + roofOver + 0.12, 0.09, 0.16), trimMat);
    ridgeTrim.position.set(0, topY + dims.roofH, 0);
    if (params.roofStyle === "Gable" || params.roofStyle === "Gambrel") house.add(ridgeTrim);

    // --- chimney ----------------------------------------------------------
    if (params.fireplaces > 0) {
      for (let i = 0; i < Math.min(2, params.fireplaces); i++) {
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.62, dims.roofH + 1.5, 0.62), new THREE.MeshStandardMaterial({ color: blueprint ? 0x2c5f9e : 0x8b5e4b, roughness: 0.9, wireframe }));
        ch.position.set(-dims.width * 0.28 + i * dims.width * 0.5, topY + (dims.roofH + 1.5) / 2 - 0.3, -dims.depth * 0.18);
        add(ch, "chimney");
      }
    }

    // --- windows ----------------------------------------------------------
    const windowsPerFloor = Math.max(2, Math.min(9, Math.round((params.totRms + params.bedrooms) / 2.6)));
    const winH = 1.02 + qualityFactor * 0.18;
    const winW = 0.72 + qualityFactor * 0.2;
    const frameMat = trimMat;
    for (let floor = 0; floor < Math.ceil(dims.stories); floor++) {
      const baseY = floor === 0 ? firstH * 0.52 : firstH + dims.floorH * 0.5;
      const scaleW = floor === 0 ? 1 : dims.stories >= 2 ? 1 : 0.72;
      const w = dims.width * scaleW;
      const d = dims.depth * scaleW;
      for (let i = 0; i < windowsPerFloor; i++) {
        const t = (i + 0.5) / windowsPerFloor - 0.5;
        // front & back
        for (const zSign of [1, -1]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.09), glassMat);
          win.position.set(t * w * 0.86, baseY, zSign * (d / 2 + 0.05));
          add(win, "windows");
          const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.16, winH + 0.16, 0.06), frameMat);
          frame.position.set(t * w * 0.86, baseY, zSign * (d / 2 + 0.02));
          house.add(frame);
        }
        // sides (fewer)
        if (i % 2 === 0) {
          for (const xSign of [1, -1]) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(0.09, winH, winW), glassMat);
            win.position.set(xSign * (w / 2 + 0.05), baseY, t * d * 0.7);
            add(win, "windows");
          }
        }
      }
    }

    // --- front door -------------------------------------------------------
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95 + qualityFactor * 0.14, 2.05, 0.12), new THREE.MeshStandardMaterial({ color: blueprint ? 0x8fc7ff : params.overallQual >= 8 ? 0x4a2f22 : 0x6b4a33, roughness: 0.6, metalness: 0.08, wireframe }));
    door.position.set(0, 1.03, dims.depth / 2 + 0.07);
    add(door, "door");
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, 0.08), trimMat);
    doorFrame.position.set(0, 1.18, dims.depth / 2 + 0.03);
    house.add(doorFrame);

    // --- open porch -------------------------------------------------------
    if (params.openPorch > 0) {
      const porchArea = params.openPorch * SQFT_TO_M2;
      const porchW = Math.min(dims.width * 0.75, Math.max(2.2, porchArea / 1.9));
      const porchD = Math.max(1.3, porchArea / porchW);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(porchW, 0.16, porchD), concreteMat);
      slab.position.set(0, 0.09, dims.depth / 2 + porchD / 2);
      add(slab, "porch");
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(porchW + 0.3, 0.14, porchD + 0.3), roofMat);
      canopy.position.set(0, 2.55, dims.depth / 2 + porchD / 2);
      house.add(canopy);
      const cols = Math.max(2, Math.round(porchW / 1.8));
      for (let i = 0; i < cols; i++) {
        const x = -porchW / 2 + (porchW / (cols - 1 || 1)) * i;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.45, 8), trimMat);
        col.position.set(cols === 1 ? 0 : x, 1.3, dims.depth / 2 + porchD - 0.12);
        house.add(col);
      }
    }

    // --- enclosed porch ---------------------------------------------------
    if (params.enclosedPorch > 0) {
      const area = params.enclosedPorch * SQFT_TO_M2;
      const w = Math.min(dims.width * 0.6, Math.max(2, area / 2.2));
      const d = Math.max(1.4, area / w);
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.3, d), glassMat);
      box.position.set(-dims.width / 2 - w / 2 + 0.2, 1.15, dims.depth / 2 - d / 2);
      add(box, "enclosedPorch");
    }

    // --- deck / screen porch ---------------------------------------------
    if (params.woodDeck > 0) {
      const area = params.woodDeck * SQFT_TO_M2;
      const w = Math.min(dims.width * 0.9, Math.max(2.4, Math.sqrt(area * 1.4)));
      const d = Math.max(1.6, area / w);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), woodMat);
      deck.position.set(0, 0.35, -dims.depth / 2 - d / 2);
      add(deck, "deck");
      for (let i = 0; i < 6; i++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), woodMat);
        post.position.set(-w / 2 + (w / 5) * i, 0.8, -dims.depth / 2 - d + 0.1);
        house.add(post);
      }
    }
    if (params.screenPorch > 0 || params.threeSsnPorch > 0) {
      const area = (params.screenPorch + params.threeSsnPorch) * SQFT_TO_M2;
      const w = Math.max(2, Math.min(dims.width * 0.5, Math.sqrt(area)));
      const d = Math.max(1.4, area / w);
      const screened = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), new THREE.MeshStandardMaterial({ color: blueprint ? 0x4d86c6 : 0x4b5a52, roughness: 0.9, transparent: true, opacity: 0.55, wireframe }));
      screened.position.set(dims.width / 2 - w / 2, 1.1, -dims.depth / 2 - d / 2);
      add(screened, "deck");
    }

    // --- garage -----------------------------------------------------------
    if (params.garageCars > 0 || params.garageArea > 0) {
      const gw = dims.garageW;
      const gd = Math.max(4, dims.garageD);
      const gh = dims.floorH * 0.92;
      const attached = params.garageType === "Attchd" || params.garageType === "BuiltIn" || params.garageType === "Basment";
      const gx = attached ? dims.width / 2 + gw / 2 - 0.25 : dims.width / 2 + gw / 2 + 2.2;
      const gz = attached ? 0 : dims.depth / 2 + gd / 2 - 1;
      const gBody = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), wallMat);
      gBody.position.set(gx, gh / 2, gz);
      add(gBody, "garage");
      const gRoof = new THREE.Mesh(roofGeometry(params.roofStyle === "Flat" ? "Flat" : "Gable", gw + 0.35, gd + 0.35, Math.min(1.6, gh * 0.42)), roofMat);
      gRoof.position.set(gx, gh, gz);
      gRoof.rotation.y = attached ? 0 : Math.PI / 2;
      house.add(gRoof);
      const doorW = Math.min(gw * 0.86, 2.6 * Math.max(1, params.garageCars));
      const gDoor = new THREE.Mesh(new THREE.BoxGeometry(doorW, gh * 0.72, 0.1), new THREE.MeshStandardMaterial({ color: blueprint ? 0x8fc7ff : 0xd8d4cc, roughness: 0.55, metalness: 0.15, wireframe }));
      gDoor.position.set(gx, gh * 0.36, gz + gd / 2 + 0.06);
      add(gDoor, "garageDoor");
    }

    // --- pool -------------------------------------------------------------
    if (params.poolArea > 0) {
      const area = params.poolArea * SQFT_TO_M2;
      const w = Math.max(2.4, Math.sqrt(area * 1.7));
      const d = Math.max(1.6, area / w);
      const pool = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), new THREE.MeshPhysicalMaterial({ color: blueprint ? 0x2f7fd6 : 0x1f8fbf, roughness: 0.08, metalness: 0.1, transmission: 0.6, transparent: true, opacity: 0.85 }));
      pool.position.set(-dims.width / 2 - w / 2 - 1.4, -0.08, -dims.depth / 2 - d / 2);
      add(pool, "pool");
    }

    st.renderer = renderer;
    st.scene = scene;
    st.camera = camera;
    st.controls = controls;

    applyView(camera, controls, view, dims);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...house.children, ...site.children], false).filter((h) => h.object.userData?.part);
      setHovered(hits[0]?.object.userData.part ?? null);
      renderer.domElement.style.cursor = hits.length ? "pointer" : "grab";
      st.dirty = true;
    };
    const onClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...house.children, ...site.children], false).filter((h) => h.object.userData?.part);
      const part = hits[0]?.object.userData.part as string | undefined;
      if (part && PART_FEATURES[part]) onSelectPart?.(part, PART_FEATURES[part].feature, PART_FEATURES[part].label);
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("click", onClick);

    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      controls.update();
      if (!reducedMotion || st.dirty || controls.autoRotate) {
        renderer.render(scene, camera);
        st.dirty = false;
      }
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
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("click", onClick);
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
  }, [params, quality, wireframe, showFoundation, showSite, transparentRoof, materialMode, dims]);

  useEffect(() => {
    const st = stateRef.current;
    if (st.controls) st.controls.autoRotate = autoRotate && !reducedMotion;
    st.dirty = true;
  }, [autoRotate, reducedMotion]);

  useEffect(() => {
    const st = stateRef.current;
    if (st.camera && st.controls) applyView(st.camera, st.controls, view, dims);
    st.dirty = true;
  }, [view, dims]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st.scene) return;
    st.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (mat && mesh.userData.part === selectedPart) {
        mat.emissive = new THREE.Color(0xd9905f);
        mat.emissiveIntensity = 0.45;
      } else if (mat && mat.emissiveIntensity) {
        mat.emissiveIntensity = mesh.userData.part === hovered ? 0.25 : 0;
      }
    });
    st.dirty = true;
  }, [selectedPart, hovered]);

  return (
    <div className="relative w-full" style={{ height }}>
      <div ref={mountRef} className="absolute inset-0 rounded-[var(--radius)]" />
      {hovered ? (
        <div className="glass-strong pointer-events-none absolute left-3 top-3 rounded-lg px-2.5 py-1.5 text-small text-[var(--text)]">
          {PART_FEATURES[hovered]?.label ?? hovered} <span className="mono text-[var(--accent)]">{PART_FEATURES[hovered]?.feature}</span>
        </div>
      ) : null}
      <div className="pointer-events-none absolute bottom-3 right-3 text-caption text-[var(--text-dim)]">
        <span className="glass pointer-events-auto rounded-full px-2.5 py-1">click a component to inspect its linked feature</span>
      </div>
    </div>
  );
}

function applyView(camera: THREE.PerspectiveCamera, controls: OrbitControls, view: CameraView, dims: { width: number; depth: number; bodyH: number; roofH: number }) {
  const span = Math.max(dims.width, dims.depth) + dims.bodyH + dims.roofH;
  const dist = span * 1.85;
  const y = dims.bodyH * 0.45;
  const positions: Record<CameraView, [number, number, number]> = {
    iso: [dist * 0.78, dist * 0.52, dist * 0.78],
    front: [0, dist * 0.22, dist],
    side: [dist, dist * 0.22, 0],
    rear: [0, dist * 0.22, -dist],
    roof: [dist * 0.16, dist * 1.05, dist * 0.28],
    bird: [dist * 0.5, dist * 1.5, dist * 0.5],
  };
  const p = positions[view] ?? positions.iso;
  camera.position.set(p[0], p[1], p[2]);
  controls.target.set(0, y, 0);
  controls.update();
  camera.lookAt(0, y, 0);
}
