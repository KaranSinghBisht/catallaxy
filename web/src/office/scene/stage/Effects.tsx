import { Bloom, EffectComposer, N8AO, SMAA, TiltShift2, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { HalfFloatType } from "three";
import { Finite } from "./Finite";
import type { Quality } from "./Stage";

/**
 * The finish: ambient occlusion so the miniature reads as solid, a light bloom that only the lit screens and
 * lamps (colours above 1) reach, a gentle tilt-shift band, neutral tone mapping (it keeps the role colours
 * true) and antialiasing. Each step down in quality drops the dearest parts first. Finite sits before the
 * bloom so a broken pixel cannot spread (see Finite.tsx).
 */
export function Effects({ quality }: { readonly quality: Quality }) {
  const high = quality === "high";
  return (
    <EffectComposer multisampling={high ? 4 : 0} enableNormalPass={false} frameBufferType={HalfFloatType}>
      <N8AO
        aoRadius={0.85}
        distanceFalloff={0.5}
        intensity={high ? 2.6 : 2}
        quality={high ? "medium" : "performance"}
        halfRes={!high}
        color="#2a2016"
      />
      <Finite />
      <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.15} intensity={0.6} radius={0.55} />
      <TiltShift2 blur={quality === "low" ? 0 : 0.035} taper={0.6} start={[0, 0.48]} end={[1, 0.48]} samples={high ? 10 : 6} direction={[0.35, 1]} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <SMAA />
    </EffectComposer>
  );
}
