import * as THREE from 'three'

// ——— Frequency band mapping: 32 logarithmic bands from 20 Hz–20 kHz ———

export function computeFreqBands() {
  const bands = []
  for (let i = 0; i < 32; i++) {
    bands.push({
      low: 20 * Math.pow(1000, i / 32),
      high: 20 * Math.pow(1000, (i + 1) / 32),
    })
  }
  return bands
}

// ——— Glow color spectrum: amber (low freq) → cyan → violet (high freq) ———

function getGlowColor(bandIndex) {
  const hue = (30 + (bandIndex / 31) * 240) / 360
  return new THREE.Color().setHSL(hue, 0.65, 0.45)
}

// ——— Tooth definitions (Universal numbering 1–32, stored as 0–31) ———

const TOOTH_DEFS = [
  // Upper right 1–8 (back → front)
  { type: 'molar',    arch: 'upper', ai: 0 },
  { type: 'molar',    arch: 'upper', ai: 1 },
  { type: 'molar',    arch: 'upper', ai: 2 },
  { type: 'premolar', arch: 'upper', ai: 3 },
  { type: 'premolar', arch: 'upper', ai: 4 },
  { type: 'canine',   arch: 'upper', ai: 5 },
  { type: 'lateral',  arch: 'upper', ai: 6 },
  { type: 'central',  arch: 'upper', ai: 7 },
  // Upper left 9–16 (front → back)
  { type: 'central',  arch: 'upper', ai: 8 },
  { type: 'lateral',  arch: 'upper', ai: 9 },
  { type: 'canine',   arch: 'upper', ai: 10 },
  { type: 'premolar', arch: 'upper', ai: 11 },
  { type: 'premolar', arch: 'upper', ai: 12 },
  { type: 'molar',    arch: 'upper', ai: 13 },
  { type: 'molar',    arch: 'upper', ai: 14 },
  { type: 'molar',    arch: 'upper', ai: 15 },
  // Lower left 17–24 (back → front)
  { type: 'molar',    arch: 'lower', ai: 0 },
  { type: 'molar',    arch: 'lower', ai: 1 },
  { type: 'molar',    arch: 'lower', ai: 2 },
  { type: 'premolar', arch: 'lower', ai: 3 },
  { type: 'premolar', arch: 'lower', ai: 4 },
  { type: 'canine',   arch: 'lower', ai: 5 },
  { type: 'lateral',  arch: 'lower', ai: 6 },
  { type: 'central',  arch: 'lower', ai: 7 },
  // Lower right 25–32 (front → back)
  { type: 'central',  arch: 'lower', ai: 8 },
  { type: 'lateral',  arch: 'lower', ai: 9 },
  { type: 'canine',   arch: 'lower', ai: 10 },
  { type: 'premolar', arch: 'lower', ai: 11 },
  { type: 'premolar', arch: 'lower', ai: 12 },
  { type: 'molar',    arch: 'lower', ai: 13 },
  { type: 'molar',    arch: 'lower', ai: 14 },
  { type: 'molar',    arch: 'lower', ai: 15 },
]

// ——— Arch position calculation ———

function computeArchPos(archIndex, arch) {
  const t = (archIndex / 15) * 2 - 1
  const isUpper = arch === 'upper'
  const w = isUpper ? 2.0 : 1.9
  const d = isUpper ? 0.9 : 0.85
  const y = isUpper ? 0.38 : -0.38

  const x = t * w * (1 - 0.12 * t * t)
  const z = d * (1 - t * t) - 0.15

  return new THREE.Vector3(x, y, z)
}

function computeArchQuat(archIndex, arch) {
  const t = (archIndex / 15) * 2 - 1
  const isUpper = arch === 'upper'
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(isUpper ? Math.PI : 0, -t * 0.55, 0, 'XYZ')
  )
}

// ——— Initial scatter: wide spread so teeth are clearly separated ———

function computeScatterPos(index) {
  // Distribute teeth in a wide spherical shell (radius 2.5–4.0)
  const goldenAngle = 2.399963
  const theta = goldenAngle * index
  const phi = Math.acos(1 - 2 * (index + 0.5) / 32)
  const r = 2.5 + Math.random() * 1.5

  return new THREE.Vector3(
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.sin(phi) * Math.sin(theta),
    r * Math.cos(phi),
  )
}

// ——— Geometry factory ———

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

function createCentralGeometry() {
  const geo = new THREE.BoxGeometry(0.28, 0.42, 0.18, 6, 8, 3)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.x -= Math.sign(v.x) * smoothstep(0.10, 0.14, Math.abs(v.x)) * 0.04
    v.z -= Math.sign(v.z) * smoothstep(0.06, 0.09, Math.abs(v.z)) * 0.03
    const yNorm = (v.y + 0.21) / 0.42
    v.x *= 1 + yNorm * 0.06
    if (v.z > 0.05) v.z += Math.sin(v.x * 14) * 0.006
    if (v.z < -0.04) {
      const r = Math.sqrt(v.x * v.x + v.y * v.y * 0.3)
      v.z += Math.max(0, (0.08 - r) * 0.1)
    }
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createLateralGeometry() {
  const geo = new THREE.BoxGeometry(0.22, 0.38, 0.16, 5, 7, 3)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.x -= Math.sign(v.x) * smoothstep(0.08, 0.11, Math.abs(v.x)) * 0.035
    v.x *= 1 + ((v.y + 0.19) / 0.38) * 0.04
    if (v.z > 0.04) v.z += Math.sin(v.x * 16) * 0.004
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createCanineGeometry() {
  const geo = new THREE.BoxGeometry(0.22, 0.50, 0.18, 6, 10, 3)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const yNorm = (v.y + 0.25) / 0.50
    const taper = 1 - yNorm * 0.55
    v.x *= taper
    v.z *= taper * 0.85
    v.x -= Math.sign(v.x) * smoothstep(0.07, 0.11, Math.abs(v.x)) * 0.025
    if (v.z > 0.03) {
      const midThird = 1 - Math.pow((yNorm - 0.45) * 2.5, 2)
      if (midThird > 0) v.z += midThird * 0.015
    }
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createPremolarGeometry() {
  const geo = new THREE.BoxGeometry(0.28, 0.32, 0.26, 6, 6, 4)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.x -= Math.sign(v.x) * smoothstep(0.10, 0.14, Math.abs(v.x)) * 0.025
    v.z -= Math.sign(v.z) * smoothstep(0.09, 0.13, Math.abs(v.z)) * 0.025
    if (v.y > 0.12) {
      const d1 = Math.sqrt(v.x * v.x + (v.z - 0.06) * (v.z - 0.06))
      const d2 = Math.sqrt(v.x * v.x + (v.z + 0.06) * (v.z + 0.06))
      v.y += Math.max(0, 1 - d1 / 0.08) * 0.035
      v.y += Math.max(0, 1 - d2 / 0.08) * 0.03
      v.y -= Math.exp(-v.z * v.z * 100) * 0.01
    }
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createMolarGeometry() {
  const geo = new THREE.BoxGeometry(0.38, 0.28, 0.32, 8, 6, 6)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    v.x -= Math.sign(v.x) * smoothstep(0.15, 0.19, Math.abs(v.x)) * 0.03
    v.z -= Math.sign(v.z) * smoothstep(0.12, 0.16, Math.abs(v.z)) * 0.03
    if (v.y > 0.10) {
      const cusps = [[0.10, 0.08], [-0.10, 0.08], [0.10, -0.08], [-0.10, -0.08]]
      let maxH = 0
      for (const [cx, cz] of cusps) {
        const d = Math.sqrt((v.x - cx) ** 2 + (v.z - cz) ** 2)
        maxH = Math.max(maxH, Math.max(0, 1 - d / 0.10) * 0.04)
      }
      v.y += maxH
      v.y -= Math.max(
        Math.exp(-v.x * v.x * 50) * 0.015,
        Math.exp(-v.z * v.z * 80) * 0.012,
      )
    }
    if (v.z > 0.10) v.z += Math.exp(-v.x * v.x * 30) * 0.01
    pos.setXYZ(i, v.x, v.y, v.z)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

const GEOMETRY_CACHE = {}
function getToothGeometry(type) {
  if (!GEOMETRY_CACHE[type]) {
    const creators = {
      central: createCentralGeometry,
      lateral: createLateralGeometry,
      canine: createCanineGeometry,
      premolar: createPremolarGeometry,
      molar: createMolarGeometry,
    }
    GEOMETRY_CACHE[type] = creators[type]()
  }
  return GEOMETRY_CACHE[type]
}

// ——— Adjacency pairs for constellation lines ———

export const ADJACENT_PAIRS = []
for (let i = 0; i < 15; i++) ADJACENT_PAIRS.push([i, i + 1])
for (let i = 16; i < 31; i++) ADJACENT_PAIRS.push([i, i + 1])

// ——— Create all 32 teeth ———

export function createTeeth(scene) {
  const freqBands = computeFreqBands()
  const teeth = []

  for (let i = 0; i < 32; i++) {
    const def = TOOTH_DEFS[i]
    const band = freqBands[i]
    const glowColor = getGlowColor(i)

    const geometry = getToothGeometry(def.type)
    // Per-tooth color variation: subtle warmth shift
    const warmthShift = (Math.random() - 0.5) * 0.04
    const baseColor = new THREE.Color(0xF0EDE4)
    baseColor.r = Math.min(1, baseColor.r + warmthShift)
    baseColor.g = Math.min(1, baseColor.g + warmthShift * 0.6)

    const material = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      roughness: 0.12 + Math.random() * 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      sheen: 0.15,
      sheenRoughness: 0.3,
      sheenColor: new THREE.Color(0xFFEEDD),
      envMapIntensity: 1.2,
      transmission: 0.10,
      thickness: 0.25,
      ior: 1.55,
      emissive: glowColor,
      emissiveIntensity: 0.0,
      transparent: true,
      opacity: 0.85,
    })

    const mesh = new THREE.Mesh(geometry, material)

    // Per-tooth scale variation: ±6%
    mesh.scale.setScalar(0.94 + Math.random() * 0.12)

    const scatterPos = computeScatterPos(i)
    mesh.position.copy(scatterPos)
    mesh.quaternion.set(
      Math.random() - 0.5, Math.random() - 0.5,
      Math.random() - 0.5, Math.random() - 0.5,
    ).normalize()
    scene.add(mesh)

    const targetPos = computeArchPos(def.ai, def.arch)
    const targetQuat = computeArchQuat(def.ai, def.arch)

    teeth.push({
      id: i,
      universalNumber: i + 1,
      type: def.type,
      arch: def.arch,
      archIndex: def.ai,
      freqBandIndex: i,
      freqLow: band.low,
      freqHigh: band.high,

      mesh,

      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.002,
        (Math.random() - 0.5) * 0.002,
        (Math.random() - 0.5) * 0.002,
      ),
      angularVelocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.02,
      ),

      baseRotationAxis: new THREE.Vector3(
        Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5,
      ).normalize(),
      baseRotationSpeed: 0.08 + Math.random() * 0.12,

      targetPosition: targetPos,
      targetQuaternion: targetQuat,

      orbitAngle: 0,
      orbitRadius: 0,
      orbitTangent1: new THREE.Vector3(),
      orbitTangent2: new THREE.Vector3(),
      isOrbiting: false,

      energy: 0,
      rawEnergy: 0,

      isLocked: false,
      lockProgress: 0,
      lockHoldTimer: 0,

      glowColor,
      emissiveIntensity: 0,

      pingTimer: 0,
    })
  }

  return teeth
}
