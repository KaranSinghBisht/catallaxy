import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, Color, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, RingGeometry, SphereGeometry } from "three";
import { useBus } from "../bus";
import { place } from "../geometry";

/**
 * Effects drawn for every mind at once, one instanced mesh each: the three "…" dots bobbing over a
 * thinking mind, and the glowing ring on the floor around a mind that wants the step.
 */

const CAPACITY = 64;
const DOTS = 3;

function useAssets() {
  const assets = useMemo(
    () => ({
      dot: new SphereGeometry(0.05, 12, 8),
      ring: place(new RingGeometry(0.44, 0.56, 48), [0, 0, 0], [-Math.PI / 2, 0, 0]),
      dotMaterial: new MeshStandardMaterial({ color: "#3b4456", roughness: 0.4 }),
      ringMaterial: new MeshBasicMaterial({ toneMapped: false, transparent: true, blending: AdditiveBlending, depthWrite: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  return assets;
}

export function Crowd() {
  const bus = useBus();
  const assets = useAssets();
  const dots = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const scratch = useMemo(() => ({ dummy: new Object3D(), color: new Color() }), []);
  useFrame(() => {
    const dotMesh = dots.current;
    const ringMesh = rings.current;
    if (dotMesh === null || ringMesh === null) return;
    const { dummy, color } = scratch;
    let dotCount = 0;
    let ringCount = 0;
    for (const figure of bus.figures.values()) {
      if (figure.dots > 0.02 && dotCount + DOTS <= CAPACITY * DOTS) {
        for (let i = 0; i < DOTS; i++) {
          const bob = 0.06 * Math.max(0, Math.sin(bus.clock * 6 - i * 0.9));
          dummy.position.set(figure.position.x + 0.2 + i * 0.12, figure.headY + 0.16 + i * 0.05 + bob, figure.position.z + 0.12);
          dummy.scale.setScalar(figure.dots * (0.75 + i * 0.12));
          dummy.updateMatrix();
          dotMesh.setMatrixAt(dotCount++, dummy.matrix);
        }
      }
      if (figure.glow > 0.02 && ringCount < CAPACITY) {
        const pulse = 1 + 0.06 * Math.sin(bus.clock * 4 + figure.slot);
        dummy.position.set(figure.position.x, 0.05, figure.position.z);
        dummy.scale.set(pulse, 1, pulse);
        dummy.updateMatrix();
        ringMesh.setMatrixAt(ringCount, dummy.matrix);
        ringMesh.setColorAt(ringCount++, color.copy(figure.color).multiplyScalar(1.6 * figure.glow));
      }
    }
    dotMesh.count = dotCount;
    ringMesh.count = ringCount;
    dotMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    if (ringMesh.instanceColor !== null) ringMesh.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={dots} args={[assets.dot, assets.dotMaterial, CAPACITY * DOTS]} count={0} frustumCulled={false} />
      <instancedMesh ref={rings} args={[assets.ring, assets.ringMaterial, CAPACITY]} count={0} frustumCulled={false} />
    </group>
  );
}
