import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;

      float d = distance(uv, vec2(0.5));
      float aberration = d * d * 0.0012;
      float r = texture2D(tDiffuse, uv + vec2(aberration, 0.0)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - vec2(aberration, 0.0)).b;

      vec4 color = vec4(r, g, b, 1.0);

      float vignette = smoothstep(0.85, 0.35, d);
      color.rgb *= mix(0.6, 1.0, vignette);

      float scanline = sin(uv.y * 800.0 + uTime * 2.0) * 0.008 + 0.992;
      color.rgb *= scanline;

      gl_FragColor = color;
    }
  `,
}

export function createComposer(renderer, scene, camera, isMobile) {
  const size = renderer.getSize(new THREE.Vector2())
  const composer = new EffectComposer(renderer)

  composer.addPass(new RenderPass(scene, camera))

  // AfterimagePass REMOVED — it was the primary blob cause.
  // With 32 emissive objects, persistent glow regions overlap and fill
  // the scene. Explicit trail geometry provides motion readability instead.

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y),
    0.45,  // strength — gentle glow halos, not washing
    0.2,   // radius — tight around source, doesn't spread far
    0.82,  // threshold — only genuinely bright peaks bloom
  )
  composer.addPass(bloomPass)
  composer.bloomPass = bloomPass

  const finalPass = new ShaderPass(FinalShader)
  composer.addPass(finalPass)
  composer.finalPass = finalPass

  return composer
}
