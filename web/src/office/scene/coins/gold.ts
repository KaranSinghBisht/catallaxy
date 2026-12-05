import { Color, MeshStandardMaterial } from "three";

/**
 * Coin gold: a warm, fairly metallic gold with a bright rim where the coin's edge turns from the camera, so
 * a stack reads as gold even where the room has little to reflect. `glow` adds an emissive core strong
 * enough to reach the bloom, for coins in flight.
 */
export function goldMaterial({ glow = 0 }: { readonly glow?: number } = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: "#f3c34f",
    metalness: 0.62,
    roughness: 0.26,
    emissive: new Color("#ffb526"),
    emissiveIntensity: 0.16 + glow,
    envMapIntensity: 1.8,
  });
  const rim = new Color("#fff1b8").multiplyScalar(0.9 + glow);
  material.onBeforeCompile = (shader) => {
    shader.uniforms["uRim"] = { value: rim };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRim;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n  float rimFacing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));\n  totalEmissiveRadiance += uRim * pow(rimFacing, 3.0);",
      );
  };
  material.customProgramCacheKey = () => `coin-gold-${glow}`;
  return material;
}
