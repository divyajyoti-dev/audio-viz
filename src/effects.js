import * as THREE from 'three'
import gsap from 'gsap'
import { ADJACENT_PAIRS } from './teeth.js'

// ——— Trail shaders ———

const trailVert = `
  attribute float alpha;
  varying float vAlpha;
  void main() {
    vAlpha = alpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const trailFrag = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha);
  }
`

// ——— Trail System ———
// Each tooth leaves a luminous filament tracing its orbital path.
// Ring buffer of positions sampled every 2 frames — zero per-frame allocation.

const MAX_TRAIL = 40

export class TrailSystem {
  constructor(teeth, scene) {
    this.data = []

    for (const tooth of teeth) {
      const positions = new Float32Array(MAX_TRAIL * 3)
      const alphas = new Float32Array(MAX_TRAIL)

      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1))
      geometry.setDrawRange(0, 0)

      const material = new THREE.ShaderMaterial({
        vertexShader: trailVert,
        fragmentShader: trailFrag,
        uniforms: { uColor: { value: tooth.glowColor.clone() } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })

      const line = new THREE.Line(geometry, material)
      scene.add(line)

      const points = []
      for (let k = 0; k < MAX_TRAIL; k++) points.push(new THREE.Vector3())

      this.data.push({ geometry, mesh: line, points, head: 0, count: 0, frame: 0 })
    }
  }

  update(teeth) {
    for (let i = 0; i < teeth.length; i++) {
      const tooth = teeth[i]
      const trail = this.data[i]

      if (tooth.isLocked) {
        trail.geometry.setDrawRange(0, 0)
        trail.count = 0
        trail.head = 0
        continue
      }

      trail.frame++
      if (trail.frame >= 2) {
        trail.frame = 0
        trail.points[trail.head].copy(tooth.mesh.position)
        trail.head = (trail.head + 1) % MAX_TRAIL
        trail.count = Math.min(trail.count + 1, MAX_TRAIL)
      }

      const pos = trail.geometry.attributes.position
      const alpha = trail.geometry.attributes.alpha
      const count = trail.count

      for (let j = 0; j < count; j++) {
        const idx = (trail.head - count + j + MAX_TRAIL) % MAX_TRAIL
        const p = trail.points[idx]
        pos.setXYZ(j, p.x, p.y, p.z)
        // Max trail opacity: 0.35 * energy (prevents additive blowout)
        alpha.setX(j, (j / Math.max(1, count - 1)) * 0.35 * tooth.energy)
      }

      pos.needsUpdate = true
      alpha.needsUpdate = true
      trail.geometry.setDrawRange(0, count)
    }
  }
}

// ——— Constellation System ———
// Glowing edges between adjacent locked teeth, forming the dental arch outline.

export class ConstellationSystem {
  constructor(scene) {
    const maxPairs = ADJACENT_PAIRS.length
    const positions = new Float32Array(maxPairs * 6)
    const colors = new Float32Array(maxPairs * 6)

    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.geometry.setDrawRange(0, 0)

    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    this.mesh = new THREE.LineSegments(this.geometry, this.material)
    scene.add(this.mesh)
  }

  update(teeth, time) {
    const pos = this.geometry.attributes.position
    const col = this.geometry.attributes.color
    let drawCount = 0

    for (const [i, j] of ADJACENT_PAIRS) {
      if (teeth[i].isLocked && teeth[j].isLocked) {
        const idx = drawCount * 2
        const p1 = teeth[i].mesh.position
        const p2 = teeth[j].mesh.position

        pos.setXYZ(idx, p1.x, p1.y, p1.z)
        pos.setXYZ(idx + 1, p2.x, p2.y, p2.z)

        const c1 = teeth[i].glowColor
        const c2 = teeth[j].glowColor
        col.setXYZ(idx, c1.r, c1.g, c1.b)
        col.setXYZ(idx + 1, c2.r, c2.g, c2.b)

        drawCount++
      }
    }

    pos.needsUpdate = true
    col.needsUpdate = true
    this.geometry.setDrawRange(0, drawCount * 2)

    const avgE = teeth.reduce((s, t) => s + t.energy, 0) / teeth.length
    this.material.opacity = 0.2 + Math.sin(time * 2) * 0.05 * avgE
  }
}

// ——— Ping System ———
// Expanding ring on each tooth lock.

export class PingSystem {
  constructor(scene) {
    this.rings = []
    for (let i = 0; i < 32; i++) {
      const geo = new THREE.TorusGeometry(0.15, 0.004, 8, 32)
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      scene.add(mesh)
      this.rings.push({ mesh, active: false, timer: 0 })
    }
  }

  trigger(index, tooth) {
    const ring = this.rings[index]
    ring.mesh.position.copy(tooth.targetPosition)
    ring.mesh.material.color.copy(tooth.glowColor)
    ring.mesh.material.opacity = 0.6
    ring.mesh.scale.setScalar(0.01)
    ring.mesh.visible = true
    ring.mesh.lookAt(0, 0, 5.5)
    ring.active = true
    ring.timer = 0
  }

  update(dt) {
    for (const ring of this.rings) {
      if (!ring.active) continue
      ring.timer += dt
      const p = ring.timer / 0.5
      if (p >= 1) {
        ring.active = false
        ring.mesh.visible = false
        continue
      }
      ring.mesh.scale.setScalar(0.01 + p * 2.5)
      ring.mesh.material.opacity = 0.6 * (1 - p)
    }
  }
}

// ——— Completion Sequence ———
// All 32 teeth locked → shockwave, chart text materialization, camera pull.

export class CompletionSequence {
  constructor(scene, camera) {
    this.scene = scene
    this.camera = camera
    this.triggered = false
    this.allLockedFrames = 0

    this.ring1 = this._createRing(0x88DDFF, 0.025)
    this.ring2 = this._createRing(0xFFCC66, 0.018)
    scene.add(this.ring1)
    scene.add(this.ring2)

    const texts = [
      'Tooth #14: Occlusal caries noted',
      'Patient reports cold sensitivity',
      'Treatment: composite restoration recommended',
      'D2391 — resin-based composite',
      'Provider: excellent case presentation',
      'Citation: 2:34 in conversation',
      'Periodontal: 3mm probing depth mesial',
      'Radiograph: no periapical pathology',
    ]

    this.textSprites = texts.map((text, i) => {
      const sprite = this._createTextSprite(text)
      sprite.visible = false
      const angle = (i / texts.length) * Math.PI * 2
      const r = 1.5 + Math.random()
      sprite.position.set(
        Math.cos(angle) * r * 0.7,
        (Math.random() - 0.5) * 1.2,
        -1.5 - Math.random() * 1.5,
      )
      scene.add(sprite)
      return sprite
    })
  }

  _createRing(color, tubeRadius) {
    const geo = new THREE.TorusGeometry(0.5, tubeRadius, 16, 64)
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.visible = false
    mesh.lookAt(0, 0, 1)
    return mesh
  }

  _createTextSprite(text) {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    canvas.width = 512
    canvas.height = 64

    ctx.font = '11px Inter, system-ui, sans-serif'
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 256, 32)

    const texture = new THREE.CanvasTexture(canvas)
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    const sprite = new THREE.Sprite(mat)
    sprite.scale.set(3, 0.375, 1)
    return sprite
  }

  check(teeth) {
    if (this.triggered) return
    const locked = teeth.filter(t => t.isLocked).length
    if (locked === teeth.length) {
      this.allLockedFrames++
      if (this.allLockedFrames > 30) this.trigger(teeth)
    } else {
      this.allLockedFrames = 0
    }
  }

  trigger(teeth) {
    this.triggered = true

    const chartEl = document.getElementById('chart-complete')
    if (chartEl) chartEl.classList.add('visible')
    setTimeout(() => chartEl?.classList.remove('visible'), 4000)

    const tl = gsap.timeline()

    // Flash: all teeth emissive spike (clamped to 1.5)
    tl.call(() => {
      teeth.forEach(t => { t.mesh.material.emissiveIntensity = 1.5 })
    }, null, 0)

    tl.to({}, {
      duration: 0.4,
      onUpdate() {
        const p = this.progress()
        teeth.forEach(t => { t.mesh.material.emissiveIntensity = 1.5 - p * 1.1 })
      },
    }, 0.05)

    // Shockwave ring 1
    tl.call(() => {
      this.ring1.visible = true
      this.ring1.scale.setScalar(0.1)
      this.ring1.material.opacity = 0.7
    }, null, 0)
    tl.to(this.ring1.scale, { x: 12, y: 12, z: 12, duration: 1.2, ease: 'power2.out' }, 0)
    tl.to(this.ring1.material, {
      opacity: 0, duration: 1.2, ease: 'power2.out',
      onComplete: () => { this.ring1.visible = false },
    }, 0)

    // Secondary ring
    tl.call(() => {
      this.ring2.visible = true
      this.ring2.scale.setScalar(0.1)
      this.ring2.material.opacity = 0.5
    }, null, 0.2)
    tl.to(this.ring2.scale, { x: 14, y: 14, z: 14, duration: 2.0, ease: 'power2.out' }, 0.2)
    tl.to(this.ring2.material, {
      opacity: 0, duration: 2.0, ease: 'power2.out',
      onComplete: () => { this.ring2.visible = false },
    }, 0.2)

    // Background shift
    tl.to(this.scene.background, {
      r: 0.039, g: 0.078, b: 0.157,
      duration: 1.5, ease: 'power2.out',
    }, 0.4)
    tl.to(this.scene.background, {
      r: 0.0196, g: 0.0314, b: 0.0627,
      duration: 1.5, ease: 'power2.in',
    }, 1.9)

    // Chart text emergence
    this.textSprites.forEach((sprite, i) => {
      tl.call(() => { sprite.visible = true }, null, 0.6 + i * 0.3)
      tl.to(sprite.material, {
        opacity: 0.15, duration: 0.5, ease: 'power2.out',
      }, 0.6 + i * 0.3)
    })

    // Fade text back out
    tl.call(() => {
      this.textSprites.forEach(sprite => {
        gsap.to(sprite.material, {
          opacity: 0, duration: 1.0,
          onComplete: () => { sprite.visible = false },
        })
      })
    }, null, 3.6)

    // Camera pull back
    tl.to(this.camera.position, { z: 7.5, duration: 2.0, ease: 'power2.inOut' }, 1.0)
    tl.to(this.camera.position, { z: 6.0, duration: 2.0, ease: 'power2.inOut' }, 4.0)

    // Reset for re-trigger
    tl.call(() => {
      this.triggered = false
      this.allLockedFrames = 0
    }, null, 6.5)
  }
}
