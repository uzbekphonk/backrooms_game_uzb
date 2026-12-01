import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const HorrorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDanger: { value: 0 },
    uUnderwater: { value: 0 },
    uDamageFlash: { value: 0 },
    uEnabled: { value: 1 },
    uLevelTint: { value: new THREE.Vector3(1.04, 1.01, 0.91) },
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
    uniform float uDanger;
    uniform float uUnderwater;
    uniform float uDamageFlash;
    uniform float uEnabled;
    uniform vec3 uLevelTint;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      if (uEnabled < 0.5) {
        gl_FragColor = texture2D(tDiffuse, uv);
        return;
      }

      // Underwater wave distortion
      if (uUnderwater > 0.01) {
        uv.x += sin(uv.y * 16.0 + uTime * 3.0) * 0.0045 * uUnderwater;
        uv.y += cos(uv.x * 14.0 + uTime * 2.5) * 0.0035 * uUnderwater;
      }

      // Subtle chromatic aberration scaled by danger
      float ca = 0.0012 + uDanger * 0.0045 + uDamageFlash * 0.006;
      vec2 dir = uv - vec2(0.5);
      float r = texture2D(tDiffuse, uv + dir * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dir * ca).b;
      vec3 col = vec3(r, g, b);

      // Cinematic horror color grading (distinct tint per level)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = mix(vec3(0.86, 0.90, 0.95), uLevelTint * 0.85, 0.35);
      col *= mix(shadowTint, uLevelTint, smoothstep(0.05, 0.75, luma));

      // Underwater deep teal tint
      if (uUnderwater > 0.01) {
        col = mix(col, col * vec3(0.45, 0.85, 0.98) + vec3(0.0, 0.05, 0.08), uUnderwater * 0.65);
      }

      // Film grain
      float grain = (rand(uv + fract(uTime)) - 0.5) * (0.04 + uDanger * 0.06);
      col += grain;

      // Subtle scanline when danger is high
      if (uDanger > 0.15) {
        float scan = sin(uv.y * 420.0 + uTime * 24.0) * 0.025 * uDanger;
        col -= scan;
      }

      // Vignette + damage blood flash
      float dist = length(uv - vec2(0.5));
      float vig = smoothstep(0.32, 0.88, dist);
      col *= 1.0 - vig * (0.42 + uDanger * 0.25);

      if (uDamageFlash > 0.01) {
        col = mix(col, vec3(0.62, 0.04, 0.04), vig * uDamageFlash * 0.85);
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

export class HorrorPostProcessor {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private gradingPass: ShaderPass;
  private outputPass: OutputPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.gradingPass = new ShaderPass(HorrorGradingShader);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.gradingPass);
    this.composer.addPass(this.outputPass);
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
  }

  update(params: {
    time: number;
    danger: number;
    underwater: number;
    damageFlash: number;
    enabled: boolean;
    levelTint?: THREE.Vector3;
  }): void {
    this.gradingPass.uniforms.uTime.value = params.time;
    this.gradingPass.uniforms.uDanger.value = params.danger;
    this.gradingPass.uniforms.uUnderwater.value = params.underwater;
    this.gradingPass.uniforms.uDamageFlash.value = params.damageFlash;
    this.gradingPass.uniforms.uEnabled.value = params.enabled ? 1 : 0;
    if (params.levelTint) {
      (this.gradingPass.uniforms.uLevelTint.value as THREE.Vector3).copy(params.levelTint);
    }
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
