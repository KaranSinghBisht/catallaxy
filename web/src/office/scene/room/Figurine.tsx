import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CylinderGeometry, MeshStandardMaterial, TorusGeometry, type BufferGeometry, type Group } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { merge, paint, place } from "../geometry";
import { BEAN, beanKit, beanMaterials } from "../minds/beanKit";

/**
 * A figure who isn't a mind: the client and the house's CFO. The same bean, with a tie or round glasses,
 * breathing quietly; it never takes part in the market.
 */

function chairGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(0.6, 0.12, 0.56, 2, 0.04), [0, 0.42, 0]), "#3d4450"),
    paint(place(new RoundedBoxGeometry(0.6, 0.8, 0.12, 2, 0.05), [0, 0.86, -0.3], [-0.08, 0, 0]), "#3d4450"),
    paint(place(new CylinderGeometry(0.035, 0.035, 0.34, 8), [0, 0.2, 0]), "#8a9099"),
    paint(place(new CylinderGeometry(0.26, 0.28, 0.04, 20), [0, 0.03, 0]), "#8a9099"),
  ]);
}

const tieGeometry = (): BufferGeometry => place(new RoundedBoxGeometry(0.09, 0.3, 0.03, 2, 0.012), [0, BEAN.bodyHeight - 0.24, BEAN.bodyRadius - 0.01], [0.12, 0, 0]);

function glassesGeometry(): BufferGeometry {
  return merge([
    place(new TorusGeometry(0.07, 0.012, 8, 24), [-0.1, 0.03, 0.29]),
    place(new TorusGeometry(0.07, 0.012, 8, 24), [0.1, 0.03, 0.29]),
    place(new CylinderGeometry(0.008, 0.008, 0.06, 6), [0, 0.04, 0.3], [0, 0, Math.PI / 2]),
  ]);
}

interface Props {
  readonly color: string;
  readonly accent: string;
  /** A tie when false is not given; glasses instead of a tie when true. */
  readonly glasses?: boolean;
  readonly seated?: boolean;
}

export function Figurine({ color, accent, glasses = false, seated = false }: Props) {
  const kit = beanKit();
  const body = useRef<Group>(null);
  const assets = useMemo(
    () => ({
      materials: beanMaterials(color),
      chair: seated ? chairGeometry() : null,
      chairMaterial: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
      accessory: glasses ? glassesGeometry() : tieGeometry(),
      accent: new MeshStandardMaterial({ color: accent, metalness: glasses ? 0.8 : 0.1, roughness: 0.35 }),
    }),
    [color, accent, glasses, seated],
  );
  useEffect(
    () => () => {
      assets.materials.all.forEach((material) => material.dispose());
      [assets.chair, assets.chairMaterial, assets.accessory, assets.accent].forEach((item) => item?.dispose());
    },
    [assets],
  );
  useFrame(({ clock }) => {
    const breath = Math.sin(clock.elapsedTime * 1.9 + color.length);
    if (body.current !== null) body.current.scale.set(1 - 0.01 * breath, 1 + 0.02 * breath, 1 - 0.01 * breath);
  });
  const lift = seated ? BEAN.seatHeight : 0;
  return (
    <group>
      {assets.chair === null ? null : <mesh geometry={assets.chair} material={assets.chairMaterial} castShadow />}
      <group ref={body} position={[0, lift, 0]}>
        <mesh geometry={kit.body} material={assets.materials.body} castShadow />
        {glasses ? null : <mesh geometry={assets.accessory} material={assets.accent} />}
        <group position={[BEAN.bodyRadius - 0.02, BEAN.shoulderY, 0]} rotation={[-0.5, 0, 0.25]}>
          <mesh geometry={kit.arm} material={assets.materials.arm} />
        </group>
        <group position={[-BEAN.bodyRadius + 0.02, BEAN.shoulderY, 0]} rotation={[-0.5, 0, -0.25]}>
          <mesh geometry={kit.arm} material={assets.materials.arm} />
        </group>
        <group position={[0, BEAN.headY, 0]}>
          <mesh geometry={kit.head} material={assets.materials.head} castShadow />
          <mesh geometry={kit.eyes} material={assets.materials.face} />
          <mesh geometry={kit.blush} material={assets.materials.blush} />
          {glasses ? <mesh geometry={assets.accessory} material={assets.accent} /> : null}
        </group>
      </group>
    </group>
  );
}
