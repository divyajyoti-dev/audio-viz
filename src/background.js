import * as THREE from 'three'

export function createBackground(scene, isMobile) {
  const elements = { starField: null, nebulae: [], dust: null, dustVelocities: null }

  // ——— Star field: clinical cosmos ———

  const starCount = isMobile ? 200 : 600
  const starPositions = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    const r = 15 + Math.random() * 5
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    starPositions[i * 3]     = r * Math.sin(phi) * Math.cos(theta)
    starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
    starPositions[i * 3 + 2] = r * Math.cos(phi)
  }

  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
  const starMat = new THREE.PointsMaterial({
    size: 0.015,
    color: 0xffffff,
    transparent: true,
    opacity: 0.25,
    sizeAttenuation: true,
    depthWrite: false,
  })
  elements.starField = new THREE.Points(starGeo, starMat)
  scene.add(elements.starField)

  // ——— Nebula planes: deep indigo + muted teal depth cues ———

  const nebulaColors = [
    { center: [20, 13, 46], edge: [5, 3, 10] },
    { center: [8, 26, 31],  edge: [3, 5, 8] },
    { center: [26, 10, 20], edge: [5, 3, 5] },
  ]

  nebulaColors.forEach((nc, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')

    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    gradient.addColorStop(0, `rgba(${nc.center.join(',')}, 0.3)`)
    gradient.addColorStop(1, `rgba(${nc.edge.join(',')}, 0)`)

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)

    const texture = new THREE.CanvasTexture(canvas)
    const geo = new THREE.PlaneGeometry(8, 8)
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set((i - 1) * 3, (Math.random() - 0.5) * 2, -8 - i * 2)
    mesh.rotation.z = Math.random() * Math.PI
    scene.add(mesh)
    elements.nebulae.push(mesh)
  })

  // ——— Ambient dust: atmosphere particles (NOT audio-reactive) ———

  const dustCount = 80
  const dustPositions = new Float32Array(dustCount * 3)
  const dustVelocities = new Float32Array(dustCount * 3)

  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3]     = (Math.random() - 0.5) * 8
    dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 6
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 8
    dustVelocities[i * 3]     = (Math.random() - 0.5) * 0.001
    dustVelocities[i * 3 + 1] = (Math.random() - 0.5) * 0.001
    dustVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.001
  }

  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
  const dustMat = new THREE.PointsMaterial({
    size: 0.008,
    color: 0xaaaacc,
    transparent: true,
    opacity: 0.12,
    sizeAttenuation: true,
    depthWrite: false,
  })
  elements.dust = new THREE.Points(dustGeo, dustMat)
  elements.dustVelocities = dustVelocities
  scene.add(elements.dust)

  return elements
}

export function updateBackground(elements) {
  if (elements.starField) {
    elements.starField.rotation.y += 0.00008
  }

  if (elements.dust) {
    const pos = elements.dust.geometry.attributes.position
    const vel = elements.dustVelocities

    for (let i = 0; i < pos.count; i++) {
      const i3 = i * 3
      pos.array[i3]     += vel[i3]
      pos.array[i3 + 1] += vel[i3 + 1]
      pos.array[i3 + 2] += vel[i3 + 2]

      if (Math.abs(pos.array[i3])     > 4) vel[i3]     *= -1
      if (Math.abs(pos.array[i3 + 1]) > 3) vel[i3 + 1] *= -1
      if (Math.abs(pos.array[i3 + 2]) > 4) vel[i3 + 2] *= -1
    }

    pos.needsUpdate = true
  }
}
