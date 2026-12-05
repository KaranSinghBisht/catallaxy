import { ShaderPass } from "postprocessing";
import { useEffect, useMemo } from "react";
import { NoBlending, ShaderMaterial, Uniform } from "three";

/**
 * Keeps one broken pixel from blacking out the picture. The frame is kept in half floats, where a pixel can
 * hold "not a number" (a degenerate normal while the camera cuts through something is enough). The bloom
 * blurs through ever smaller copies of the frame, and anything averaged with such a pixel is not a number
 * either, so a single one grew into black rectangles, and now and then a whole black frame, during camera
 * moves. This pass runs before the bloom and rewrites the frame with zero for any channel that is not a
 * number, and the rest held between zero and a cap, so what the later effects read is always a colour.
 *
 * It is a pass of its own, not an effect: the composer merges neighbouring effects into one pass, and
 * effects that share a pass all read the same input, so as an effect it would not come before the bloom.
 */
const LIMIT = "32.0";

const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

// The test reads the float's bits. A compiler that is told to assume every float is a number (Metal's fast
// maths) may drop a float comparison, but not an integer one. Above infinity's bit pattern is "not a number".
const fragmentShader = /* glsl */ `
uniform sampler2D inputBuffer;
varying vec2 vUv;

bool broken(const in float value) {
  return (floatBitsToUint(value) & 0x7fffffffu) > 0x7f800000u;
}

float finite(const in float value, const in float otherwise, const in float most) {
  return broken(value) ? otherwise : clamp(value, 0.0, most);
}

void main() {
  vec4 texel = texture2D(inputBuffer, vUv);
  gl_FragColor = vec4(finite(texel.r, 0.0, LIMIT), finite(texel.g, 0.0, LIMIT), finite(texel.b, 0.0, LIMIT), finite(texel.a, 1.0, 1.0));
}
`;

function finitePass(): ShaderPass {
  const material = new ShaderMaterial({
    name: "FiniteMaterial",
    defines: { LIMIT },
    uniforms: { inputBuffer: new Uniform(null) },
    vertexShader,
    fragmentShader,
    blending: NoBlending,
    toneMapped: false,
    depthWrite: false,
    depthTest: false,
  });
  return new ShaderPass(material, "inputBuffer");
}

export function Finite() {
  const pass = useMemo(finitePass, []);
  useEffect(() => () => pass.dispose(), [pass]);
  return <primitive object={pass} dispose={null} />;
}
