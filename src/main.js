import * as THREE from 'three'
import { AudioEngine } from './audio.js'
import { createTeeth } from './teeth.js'
import { updatePhysics, updateAudioEnergy, checkLockStates } from './physics.js'
import { TrailSystem, ConstellationSystem, PingSystem, CompletionSequence } from './effects.js'
import { createBackground, updateBackground } from './background.js'
import { createComposer } from './post.js'

// ——— Config ———

const isMobile = window.innerWidth < 768

// ——— Renderer ———

const container = document.getElementById('canvas-container')

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0
renderer.outputColorSpace = THREE.SRGBColorSpace
container.appendChild(renderer.domElement)

// ——— Scene ———

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x050810)

// ——— Camera ———

const camera = new THREE.PerspectiveCamera(
  40, window.innerWidth / window.innerHeight, 0.1, 100,
)
camera.position.set(0, 0, 6.0)
camera.lookAt(0, 0, 0)

// ——— Environment map (PMREM for PBR reflections on enamel) ———

const pmremGenerator = new THREE.PMREMGenerator(renderer)

const envScene = new THREE.Scene()
envScene.background = new THREE.Color(0x0A1020)

const envSphere = new THREE.Mesh(
  new THREE.SphereGeometry(5, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0x112244, side: THREE.BackSide }),
)
envScene.add(envSphere)

const envWarm = new THREE.PointLight(0xFF8844, 50, 20)
envWarm.position.set(5, 3, 5)
envScene.add(envWarm)

const envCool = new THREE.PointLight(0x4488FF, 50, 20)
envCool.position.set(-5, -3, 5)
envScene.add(envCool)

scene.environment = pmremGenerator.fromScene(envScene).texture
pmremGenerator.dispose()

// ——— Scene lighting (reduced to prevent overexposure) ———

scene.add(new THREE.AmbientLight(0x1A1A2E, 0.4))

const keyLight = new THREE.PointLight(0xFFFFFF, 20)
keyLight.position.set(0, 2, 4)
scene.add(keyLight)

const warmFill = new THREE.PointLight(0xFF8844, 6)
warmFill.position.set(-2, -1, 2)
scene.add(warmFill)

const coolFill = new THREE.PointLight(0x4488FF, 5)
coolFill.position.set(2, -1, 2)
scene.add(coolFill)

const rimLight = new THREE.PointLight(0x6688CC, 8)
rimLight.position.set(0, 0, -3)
scene.add(rimLight)

const energyLight = new THREE.PointLight(0xFF8800, 0)
energyLight.position.set(0, 0, 3)
scene.add(energyLight)

const _lowColor = new THREE.Color(0xFF8800)
const _highColor = new THREE.Color(0xAADDFF)

// ——— Systems ———

const teeth = createTeeth(scene)
const audio = new AudioEngine()
const trails = new TrailSystem(teeth, scene)
const constellation = new ConstellationSystem(scene)
const pings = new PingSystem(scene)
const completion = new CompletionSequence(scene, camera)
const background = createBackground(scene, isMobile)
const composer = createComposer(renderer, scene, camera, isMobile)

// ——— Clock ———

const clock = new THREE.Clock()

// ——— UI elements ———

const preMic = document.getElementById('pre-mic')
const postMic = document.getElementById('post-mic')
const recordingStatus = document.getElementById('recording-status')
const progressFill = document.getElementById('progress-fill')
const progressLabel = document.getElementById('progress-label')
const spectralInfo = document.getElementById('spectral-info')

document.getElementById('btn-listen').addEventListener('click', async () => {
  try {
    await audio.init()
    preMic.style.display = 'none'
    postMic.style.display = 'block'
    recordingStatus.style.display = 'flex'
  } catch (e) {
    // Mic denied — scene stays as a beautiful ambient scatter galaxy
    console.warn('Microphone access denied:', e)
  }
})

// ——— Resize ———

window.addEventListener('resize', () => {
  const w = window.innerWidth
  const h = window.innerHeight
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  composer.setSize(w, h)
})

// ——— Render loop ———

function animate() {
  requestAnimationFrame(animate)

  const delta = Math.min(clock.getDelta(), 0.05)
  const t = clock.getElapsedTime()

  // Audio analysis
  audio.update()
  updateAudioEnergy(teeth, audio)

  // Orbital mechanics, drift, repulsion
  updatePhysics(teeth, audio, delta, t)

  // Lock/unlock state transitions
  checkLockStates(
    teeth, audio,
    (tooth) => pings.trigger(tooth.id, tooth),
    null,
  )

  // Orbital trail filaments
  trails.update(teeth)

  // Constellation connections between locked neighbors
  constellation.update(teeth, t)

  // Ping ring animations
  pings.update(delta)

  // Completion sequence check
  completion.check(teeth)

  // Per-tooth emissive glow
  updateEmissive(teeth, t)

  // Dynamic lighting from voice energy
  updateLighting()

  // Background element animation
  updateBackground(background)

  // Camera micro-drift
  updateCamera(t)

  // UI state
  updateUI()

  // Custom shader time uniform
  if (composer.finalPass) {
    composer.finalPass.uniforms.uTime.value = t
  }

  composer.render(delta)
}

// ——— Emissive intensity: clamped to prevent bloom blowout ———

function updateEmissive(teeth, t) {
  for (const tooth of teeth) {
    let targetEmissive

    if (tooth.isLocked) {
      targetEmissive = 0.12 + tooth.energy * 0.3
    } else if (audio.isActive) {
      targetEmissive = tooth.energy * 0.35
    } else {
      targetEmissive = 0.05 + Math.sin(t * 0.8 + tooth.id * 0.4) * 0.03
    }

    targetEmissive = Math.min(targetEmissive, 0.7)

    // Smooth interpolation to target
    tooth.mesh.material.emissiveIntensity +=
      (targetEmissive - tooth.mesh.material.emissiveIntensity) * 0.12

    if (!tooth.isLocked) {
      const targetOpacity = audio.isActive
        ? 0.85 + Math.min(1, Math.max(0, (tooth.energy - 0.15) / 0.55)) * 0.15
        : 0.85
      tooth.mesh.material.opacity += (targetOpacity - tooth.mesh.material.opacity) * 0.08
    }
  }
}

// ——— Energy-driven light: scene brightens with voice (restrained) ———

function updateLighting() {
  const ge = audio.globalEnergy || 0
  energyLight.intensity = ge * 25
  energyLight.color.lerpColors(_lowColor, _highColor, ge)
}

// ——— Camera micro-drift ———

function updateCamera(t) {
  camera.position.x = Math.sin(t * 0.15) * 0.06
  camera.position.y = Math.cos(t * 0.12) * 0.04
  camera.lookAt(0, 0, 0)
}

// ——— UI: progress bar + spectral centroid readout ———

function updateUI() {
  if (!audio.isActive) return

  const locked = teeth.filter(t => t.isLocked).length
  const pct = (locked / teeth.length) * 100

  progressFill.style.width = `${pct}%`
  progressLabel.textContent = `${locked} / ${teeth.length} teeth`
  spectralInfo.textContent = `spectral centroid: ${Math.round(audio.spectralCentroid)}Hz`
}

// ——— Start ———

animate()
