/**
 * Blue and purple lava for the page background.
 *
 * A domain-warped noise field: noise is fed back into its own coordinates three times
 * (f(p + f(p + f(p)))), which turns plain cloudy noise into slow folding, merging shapes.
 * Time only nudges the offsets, so nothing ever moves fast; it just keeps changing shape.
 *
 * Rendered at a fraction of screen resolution (the field has no fine detail to lose) and
 * upscaled by the browser, so it costs very little even on a phone.
 */

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uRes;
uniform float uTime;
uniform float uScroll;

// 2D simplex noise. Ian McEwan, Ashima Arts (MIT).
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

// Three soft octaves: big shapes with a little texture on their edges.
float fbm(vec2 p) {
  float f = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    f += a * snoise(p);
    p = ROT * p * 1.9 + 17.1;
    a *= 0.42;
  }
  return f;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  // Zoomed in: two or three large shapes across the screen, not a texture.
  vec2 p = uv * 0.62;
  p.y -= uScroll * 0.10; // the field drifts up a little as the page scrolls
  float t = uTime;

  vec2 q = vec2(
    fbm(p + vec2(0.0, 0.0) + vec2(0.030, 0.018) * t),
    fbm(p + vec2(5.2, 1.3) + vec2(-0.024, 0.026) * t)
  );
  vec2 r = vec2(
    fbm(p + 1.35 * q + vec2(1.7, 9.2) + vec2(0.017, -0.021) * t),
    fbm(p + 1.35 * q + vec2(8.3, 2.8) + vec2(-0.019, 0.015) * t)
  );
  float f = fbm(p + 1.15 * r + vec2(0.0, 0.009 * t));
  float v = clamp(0.5 + 0.75 * f, 0.0, 1.0);

  vec3 base   = vec3(0.010, 0.012, 0.042);
  vec3 navy   = vec3(0.026, 0.048, 0.185);
  vec3 blue   = vec3(0.070, 0.190, 0.660);
  vec3 purple = vec3(0.340, 0.120, 0.640);
  vec3 orchid = vec3(0.640, 0.330, 0.920);

  // Which colour a blob takes comes from a different warp layer than how bright it is,
  // so blue and purple drift through each other instead of sitting in fixed bands.
  float hue = smoothstep(-0.40, 0.40, r.x - 0.7 * q.y);
  vec3 tint = mix(blue, purple, hue);

  float body = smoothstep(0.32, 0.90, v);
  vec3 col = mix(base, navy, smoothstep(0.05, 0.55, v));
  col = mix(col, tint, body * body * 0.78);
  col += orchid * smoothstep(0.78, 1.0, v) * 0.16 * (0.35 + 0.65 * hue);

  // Quieter toward the bottom of the screen, where body text usually sits.
  float y = gl_FragCoord.y / uRes.y;
  col *= mix(0.66, 1.0, smoothstep(0.0, 0.85, y));

  // Dither to stop banding in the dark gradients.
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`

/** Roughly how many pixels the shader draws per frame, whatever the screen size. */
const PIXEL_BUDGET = 200_000

export type Lava = {
  /** Draw one frame. `time` in seconds, `scroll` in viewport heights. */
  render: (time: number, scroll: number) => void
  resize: () => void
  destroy: () => void
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('Background shader failed to compile:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/** Returns null when WebGL is unavailable, so the caller can fall back to CSS. */
export function createLava(canvas: HTMLCanvasElement): Lava | null {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null

  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  if (!vs || !fs) return null
  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  // One triangle that covers the whole screen.
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

  const uRes = gl.getUniformLocation(program, 'uRes')
  const uTime = gl.getUniformLocation(program, 'uTime')
  const uScroll = gl.getUniformLocation(program, 'uScroll')

  const resize = () => {
    const w = window.innerWidth
    const h = window.innerHeight
    const scale = Math.min(0.42, Math.sqrt(PIXEL_BUDGET / Math.max(1, w * h)))
    const pw = Math.max(1, Math.round(w * scale))
    const ph = Math.max(1, Math.round(h * scale))
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
      gl.viewport(0, 0, pw, ph)
    }
    gl.uniform2f(uRes, pw, ph)
  }
  resize()

  return {
    render(time, scroll) {
      if (gl.isContextLost()) return
      gl.uniform1f(uTime, time)
      gl.uniform1f(uScroll, scroll)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    resize,
    destroy() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
