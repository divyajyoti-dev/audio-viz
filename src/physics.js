import * as THREE from 'three'
import gsap from 'gsap'

const _diff = new THREE.Vector3()
const _steer = new THREE.Vector3()
const _orbitPos = new THREE.Vector3()
const _rotQuat = new THREE.Quaternion()
const _wobbleAxis = new THREE.Vector3()

// ——— Main physics update ———

export function updatePhysics(teeth, audio, dt, time) {
  const isTransient = audio.isActive && audio.isTransient()

  for (const tooth of teeth) {
    if (tooth.isLocked) continue

    if (!audio.isActive || tooth.energy < 0.12) {
      updateAdrift(tooth, dt, time, audio)
    } else {
      updateCaptured(tooth, dt, time, audio, isTransient)
    }
  }

  applyRepulsion(teeth)
}

function wobbleAxisOf(tooth) {
  const a = tooth.baseRotationAxis
  _wobbleAxis.set(a.y - a.z, a.z - a.x, a.x - a.y)
  const len = _wobbleAxis.length()
  if (len > 0.001) _wobbleAxis.divideScalar(len)
  else _wobbleAxis.set(1, 0, 0)
  return _wobbleAxis
}

// ——— Phase 1: Adrift — slow floating, layered rotation ———

function updateAdrift(tooth, dt, time, audio) {
  const dtS = dt * 60
  tooth.velocity.multiplyScalar(0.993)

  // Lazy gravitational pull toward scene center
  _diff.copy(tooth.mesh.position).multiplyScalar(-0.00003)
  tooth.velocity.add(_diff)

  // Silence: gentle outward drift
  if (audio.isSilent) {
    _diff.copy(tooth.mesh.position)
    const len = _diff.length()
    if (len > 0.01) {
      _diff.divideScalar(len).multiplyScalar(0.0002)
      tooth.velocity.add(_diff)
    }
  }

  // Tiny brownian noise
  tooth.velocity.x += (Math.random() - 0.5) * 0.0001
  tooth.velocity.y += (Math.random() - 0.5) * 0.0001
  tooth.velocity.z += (Math.random() - 0.5) * 0.0001

  // Clamp micro-jitter: kill velocity below perceptual threshold
  if (tooth.velocity.lengthSq() < 1e-8) tooth.velocity.set(0, 0, 0)

  tooth.mesh.position.addScaledVector(tooth.velocity, dtS)

  // Slow consistent spin
  const globalBoost = audio.isActive ? audio.globalEnergy * 0.2 : 0
  const rotSpeed = (tooth.baseRotationSpeed + globalBoost) * dt
  _rotQuat.setFromAxisAngle(tooth.baseRotationAxis, rotSpeed)
  tooth.mesh.quaternion.premultiply(_rotQuat)

  // Subtle wobble when audio present
  if (audio.isActive && tooth.energy > 0.03) {
    const wobble = Math.sin(time * 2.5 + tooth.id * 0.7) * tooth.energy * 0.004
    _rotQuat.setFromAxisAngle(wobbleAxisOf(tooth), wobble)
    tooth.mesh.quaternion.premultiply(_rotQuat)
  }

  tooth.isOrbiting = false
}

// ——— Phase 2: Captured — decaying spiral orbit toward target ———

function updateCaptured(tooth, dt, time, audio, isTransient) {
  if (!tooth.isOrbiting) initOrbit(tooth)

  const energy = tooth.energy
  const dtS = dt * 60

  // Transient velocity burst: one-shot kick per transient window
  if (isTransient && !tooth._transientApplied) {
    tooth.velocity.multiplyScalar(1.8)
    tooth._transientApplied = true
  } else if (!isTransient) {
    tooth._transientApplied = false
  }

  const transientMult = isTransient ? 1.4 : 1.0

  // Orbit decay: gentler so spirals are visible (0.015 per frame at full energy)
  tooth.orbitRadius *= Math.pow(1 - energy * 0.015, dtS)

  // Angular speed: 0.06 base + energy-driven (range: ~0.06–0.18)
  tooth.orbitAngle += (0.06 + energy * 0.10) * dtS * transientMult

  // Compute current orbital waypoint
  _orbitPos.copy(tooth.targetPosition)
  _orbitPos.addScaledVector(tooth.orbitTangent1, Math.cos(tooth.orbitAngle) * tooth.orbitRadius)
  _orbitPos.addScaledVector(tooth.orbitTangent2, Math.sin(tooth.orbitAngle) * tooth.orbitRadius)

  // Steer toward orbital waypoint
  _steer.subVectors(_orbitPos, tooth.mesh.position)
  const dist = _steer.length()
  if (dist > 0.001) _steer.divideScalar(dist)
  _steer.multiplyScalar(energy * 0.005 * transientMult)

  tooth.velocity.add(_steer)
  tooth.velocity.multiplyScalar(0.93)
  tooth.mesh.position.addScaledVector(tooth.velocity, dtS)

  // Rotation: base spin diminishes with energy
  const baseSpeed = tooth.baseRotationSpeed * (1 - energy * 0.9) * dt
  if (Math.abs(baseSpeed) > 0.0001) {
    _rotQuat.setFromAxisAngle(tooth.baseRotationAxis, baseSpeed)
    tooth.mesh.quaternion.premultiply(_rotQuat)
  }

  // Slerp toward target orientation
  const slerpFactor = Math.min(energy * 0.02 * dtS, 0.1)
  tooth.mesh.quaternion.slerp(tooth.targetQuaternion, slerpFactor)

  // Local wobble: peaks at mid-energy (parabola: energy*(1-energy))
  const wobbleStrength = energy * (1 - energy) * 4 * 0.004
  if (wobbleStrength > 0.0002) {
    const wobble = Math.sin(time * 3.0 + tooth.id * 0.9) * wobbleStrength
    _rotQuat.setFromAxisAngle(wobbleAxisOf(tooth), wobble)
    tooth.mesh.quaternion.premultiply(_rotQuat)
  }

  tooth.lockProgress = 1 - Math.min(1, tooth.orbitRadius / 0.5)
}

// ——— Orbital plane initialization ———

function initOrbit(tooth) {
  const pos = tooth.mesh.position
  const target = tooth.targetPosition

  _diff.subVectors(pos, target)
  tooth.orbitRadius = _diff.length()
  if (tooth.orbitRadius < 0.001) {
    _diff.set(1, 0, 0)
    tooth.orbitRadius = 0.5
  }
  _diff.normalize()

  const up = Math.abs(_diff.y) < 0.9
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(1, 0, 0)
  const planeNormal = new THREE.Vector3().crossVectors(_diff, up).normalize()

  // Random orbital plane per tooth
  const q = new THREE.Quaternion().setFromAxisAngle(_diff, Math.random() * Math.PI * 2)
  planeNormal.applyQuaternion(q)

  tooth.orbitTangent1 = _diff.clone()
  tooth.orbitTangent2 = new THREE.Vector3().crossVectors(planeNormal, _diff).normalize()

  tooth.orbitAngle = 0
  tooth.isOrbiting = true
}

// ——— Inter-tooth repulsion: wider radius (0.55), stronger force ———

function applyRepulsion(teeth) {
  const REPULSION_DIST = 0.65

  for (let i = 0; i < teeth.length; i++) {
    if (teeth[i].isLocked) continue
    for (let j = i + 1; j < teeth.length; j++) {
      if (teeth[j].isLocked) continue

      _diff.subVectors(teeth[i].mesh.position, teeth[j].mesh.position)
      const d = _diff.length()

      if (d < REPULSION_DIST && d > 0.001) {
        const force = 0.004 * (1 - d / REPULSION_DIST)
        _diff.normalize().multiplyScalar(force)
        teeth[i].velocity.add(_diff)
        teeth[j].velocity.sub(_diff)
      }
    }
  }
}

// ——— Audio energy routing ———

export function updateAudioEnergy(teeth, audio) {
  if (!audio.isActive) return

  let totalEnergy = 0
  for (const tooth of teeth) {
    const raw = audio.getBandEnergy(tooth.freqLow, tooth.freqHigh)
    tooth.rawEnergy = raw
    tooth.energy = tooth.energy * 0.80 + raw * 0.20

    // Noise floor clamp
    if (tooth.energy < 0.015) tooth.energy = 0
    tooth.energy = Math.min(1, tooth.energy)
    totalEnergy += tooth.energy
  }

  audio.globalEnergy = totalEnergy / teeth.length

  if (audio.globalEnergy < 0.025) {
    audio.silenceFrames++
    audio.isSilent = audio.silenceFrames > 80
  } else {
    audio.silenceFrames = 0
    audio.isSilent = false
  }
}

// ——— Lock / Unlock state machine ———

export function checkLockStates(teeth, audio, onLock, onUnlock) {
  for (const tooth of teeth) {
    if (tooth.isLocked) {
      if (tooth.energy < 0.30) {
        tooth.lockHoldTimer++
        if (tooth.lockHoldTimer > 90) {
          tooth.isLocked = false
          tooth.lockHoldTimer = 0
          tooth.isOrbiting = false

          const outDir = new THREE.Vector3()
            .subVectors(tooth.mesh.position, tooth.targetPosition)
          if (outDir.length() < 0.001) outDir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
          outDir.normalize()
          tooth.velocity.copy(outDir).multiplyScalar(0.006)
          tooth.velocity.x += (Math.random() - 0.5) * 0.003
          tooth.velocity.y += (Math.random() - 0.5) * 0.003
          tooth.velocity.z += (Math.random() - 0.5) * 0.003
          if (onUnlock) onUnlock(tooth)
        }
      } else {
        tooth.lockHoldTimer = 0
      }
    } else if (tooth.energy > 0.65 && tooth.orbitRadius < 0.08 && tooth.isOrbiting) {
      lockTooth(tooth)
      if (onLock) onLock(tooth)
    }
  }
}

// ——— Phase 3: Lock — GSAP spring snap ———

function lockTooth(tooth) {
  tooth.isLocked = true
  tooth.lockHoldTimer = 0
  tooth.pingTimer = 1.0

  const duration = 0.40 - tooth.energy * 0.15
  const delay = Math.random() * 0.04

  const startQuat = tooth.mesh.quaternion.clone()

  gsap.to(tooth.mesh.position, {
    x: tooth.targetPosition.x,
    y: tooth.targetPosition.y,
    z: tooth.targetPosition.z,
    duration,
    delay,
    ease: 'elastic.out(1.2, 0.5)',
  })

  const proxy = { t: 0 }
  gsap.to(proxy, {
    t: 1,
    duration,
    delay,
    ease: 'elastic.out(1.2, 0.5)',
    onUpdate() {
      tooth.mesh.quaternion.slerpQuaternions(startQuat, tooth.targetQuaternion, proxy.t)
    },
  })

  gsap.to(tooth.mesh.material, {
    opacity: 1.0,
    duration: duration * 0.5,
    delay,
    ease: 'expo.out',
  })
}
