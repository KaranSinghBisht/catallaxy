import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from "three";
import { useBus, type Figure } from "../bus";
import { merge, place } from "../geometry";

/**
 * Effects drawn for every mind at once, one instanced mesh each: a little thought cloud with "…" bobbing in
 * it over every thinking mind (turned to face the camera), and the glowing ring on the floor around a mind
 * that wants the step. Thoughts' words, when shown, are the bubbles' job (MindTag).
 */

const CAPACITY = 64;
const DOTS = 3;

/** A puffy cloud, flattened towards the camera, with two small puffs trailing down to the mind's head. */
function cloudGeometry(): BufferGeometry {
  const puff = (x: number, y: number, r: number) => place(new SphereGeometry(r, 16, 12), [x, y, 0], [0, 0, 0], [1, 1, 0.5]);
  return merge([puff(0, 0, 0.16), puff(-0.15, -0.03, 0.12), puff(0.16, -0.02, 0.13), puff(0.04, 0.08, 0.12), puff(-0.2, -0.22, 0.045), puff(-0.27, -0.32, 0.03)]);
}

function useAssets() {
  const assets = useMemo(
    () => ({
      cloud: cloudGeometry(),
      dot: new SphereGeometry(0.032, 10, 8),
      ring: place(new RingGeometry(0.44, 0.56, 48), [0, 0, 0], [-Math.PI / 2, 0, 0]),
      cloudMaterial: new MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, emissive: "#ffffff", emissiveIntensity: 0.22 }),
      dotMaterial: new MeshBasicMaterial({ color: "#3b4456" }),
      ringMaterial: new MeshBasicMaterial({ toneMapped: false, transparent: true, blending: AdditiveBlending, depthWrite: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  return assets;
}

interface Frame {
  readonly right: Vector3;
  readonly up: Vector3;
  readonly back: Vector3;
  readonly center: Vector3;
  readonly dummy: Object3D;
}

/** Places one thinking mind's cloud and its three dots, facing the camera. */
function placeCloud(figure: Figure, clock: number, frame: Frame, clouds: InstancedMesh, cloudIndex: number, dots: InstancedMesh, dotIndex: number): void {
  const { right, up, back, center, dummy } = frame;
  const scale = figure.dots;
  center.set(figure.position.x, figure.headY + 0.42, figure.position.z).addScaledVector(right, 0.3);
  dummy.position.copy(center);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  clouds.setMatrixAt(cloudIndex, dummy.matrix);
  for (let i = 0; i < DOTS; i++) {
    const bob = 0.03 * Math.max(0, Math.sin(clock * 6 - i * 0.9));
    dummy.position.copy(center).addScaledVector(right, (i - 1) * 0.1 * scale).addScaledVector(up, bob * scale).addScaledVector(back, 0.09 * scale);
    dummy.updateMatrix();
    dots.setMatrixAt(dotIndex + i, dummy.matrix);
  }
}

export function Crowd() {
  const bus = useBus();
  const assets = useAssets();
  const clouds = useRef<InstancedMesh>(null);
  const dots = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const frame = useMemo<Frame>(() => ({ right: new Vector3(), up: new Vector3(), back: new Vector3(), center: new Vector3(), dummy: new Object3D() }), []);
  const color = useMemo(() => new Color(), []);
  useFrame(({ camera }) => {
    const [cloudMesh, dotMesh, ringMesh] = [clouds.current, dots.current, rings.current];
    if (cloudMesh === null || dotMesh === null || ringMesh === null) return;
    frame.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    frame.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    frame.back.set(0, 0, 1).applyQuaternion(camera.quaternion);
    let cloudCount = 0;
    let ringCount = 0;
    for (const figure of bus.figures.values()) {
      if (figure.dots > 0.02 && cloudCount < CAPACITY && !bus.thoughts.has(figure.id)) {
        frame.dummy.quaternion.copy(camera.quaternion);
        placeCloud(figure, bus.clock, frame, cloudMesh, cloudCount, dotMesh, cloudCount * DOTS);
        cloudCount++;
      }
      if (figure.glow > 0.02 && ringCount < CAPACITY) {
        const pulse = 1 + 0.06 * Math.sin(bus.clock * 4 + figure.slot);
        frame.dummy.quaternion.identity();
        frame.dummy.position.set(figure.position.x, 0.05, figure.position.z);
        frame.dummy.scale.set(pulse, 1, pulse);
        frame.dummy.updateMatrix();
        ringMesh.setMatrixAt(ringCount, frame.dummy.matrix);
        ringMesh.setColorAt(ringCount++, color.copy(figure.color).multiplyScalar(1.6 * figure.glow));
      }
    }
    cloudMesh.count = cloudCount;
    dotMesh.count = cloudCount * DOTS;
    ringMesh.count = ringCount;
    for (const mesh of [cloudMesh, dotMesh, ringMesh]) mesh.instanceMatrix.needsUpdate = true;
    if (ringMesh.instanceColor !== null) ringMesh.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={clouds} args={[assets.cloud, assets.cloudMaterial, CAPACITY]} count={0} frustumCulled={false} />
      <instancedMesh ref={dots} args={[assets.dot, assets.dotMaterial, CAPACITY * DOTS]} count={0} frustumCulled={false} />
      <instancedMesh ref={rings} args={[assets.ring, assets.ringMaterial, CAPACITY]} count={0} frustumCulled={false} />
    </group>
  );
}
