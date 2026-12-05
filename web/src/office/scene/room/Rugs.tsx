import { Text } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { ExtrudeGeometry, MeshStandardMaterial, type BufferGeometry } from "three";
import { PIT_LABEL } from "../../pits";
import { FONTS } from "../fonts";
import { merge, paint, place, roundedRect } from "../geometry";
import type { Layout, Rug } from "../layout";
import { darken, PIT_TINT } from "../theme";

/** A rug under each pit, with a stitched border, and the pit's name printed on the floor beside it. */

function rugPart(rug: Rug, grow: number, height: number, color: string): BufferGeometry {
  const [w, d] = rug.size;
  const shape = roundedRect(w + grow, d + grow, 0.32 + grow / 2);
  const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 6 });
  place(geometry, [rug.center[0], 0.014, rug.center[2]], [-Math.PI / 2, 0, 0]);
  return paint(geometry, color);
}

function rugsGeometry(rugs: readonly Rug[]): BufferGeometry | null {
  if (rugs.length === 0) return null;
  return merge(rugs.flatMap((rug) => [rugPart(rug, 0.22, 0.018, darken(PIT_TINT[rug.pit].rug, 0.1)), rugPart(rug, 0, 0.026, PIT_TINT[rug.pit].rug)]));
}

export function Rugs({ layout }: { readonly layout: Layout }) {
  const geometry = useMemo(() => rugsGeometry(layout.rugs), [layout]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), []);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group>
      {geometry === null ? null : <mesh geometry={geometry} material={material} receiveShadow />}
      {layout.rugs.map((rug) => (
        <Text
          key={rug.pit}
          font={FONTS.mono}
          fontSize={0.3}
          letterSpacing={0.16}
          color={PIT_TINT[rug.pit].ink}
          anchorX="left"
          anchorY="bottom"
          position={[rug.label[0], 0.05, rug.label[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {PIT_LABEL[rug.pit].toUpperCase()}
        </Text>
      ))}
    </group>
  );
}
