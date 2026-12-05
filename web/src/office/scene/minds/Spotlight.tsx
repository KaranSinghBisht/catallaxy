import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CircleGeometry, Color, CylinderGeometry, DoubleSide, ShaderMaterial, type Group } from "three";
import { useBus } from "../bus";
import { place } from "../geometry";

/**
 * A soft beam of light on the step's winner, from the moment the gavel falls until it has used its tool:
 * a glowing cone from above and a pool of light on the floor, tinted with the winner's role colour.
 */

const HEIGHT = 4.6;

const beamShader = (fade: string) => ({
  uniforms: { uColor: { value: new Color("#fff4dc") }, uLevel: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(position, 1.0);
      vNormal = normalize(mat3(modelMatrix) * normal);
      vView = normalize(cameraPosition - world.xyz);
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uLevel;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      ${fade}
      gl_FragColor = vec4(uColor * alpha * uLevel, 1.0);
    }`,
});

/** The cone fades toward its top and its silhouette's edges; the pool fades from its centre. */
const CONE_FADE = "float facing = abs(dot(normalize(vNormal), normalize(vView))); float alpha = 0.34 * pow(facing, 1.6) * pow(1.0 - vUv.y, 0.7) * smoothstep(0.0, 0.08, vUv.y);";
const POOL_FADE = "float d = distance(vUv, vec2(0.5)) * 2.0; float alpha = 0.55 * pow(max(1.0 - d, 0.0), 1.8);";

function material(fade: string): ShaderMaterial {
  return new ShaderMaterial({ ...beamShader(fade), transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, toneMapped: false });
}

export function Spotlight() {
  const bus = useBus();
  const group = useRef<Group>(null);
  const assets = useMemo(
    () => ({
      cone: place(new CylinderGeometry(0.32, 1.15, HEIGHT, 40, 1, true), [0, HEIGHT / 2, 0]),
      pool: place(new CircleGeometry(1.25, 48), [0, 0.06, 0.15], [-Math.PI / 2, 0, 0]),
      coneMaterial: material(CONE_FADE),
      poolMaterial: material(POOL_FADE),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  const level = useRef(0);
  const tint = useMemo(() => new Color(), []);
  useFrame((_, delta) => {
    const rig = group.current;
    if (rig === null) return;
    const winner = bus.floor.minds.find((mind) => mind.spotlight);
    const figure = winner === undefined ? undefined : bus.figures.get(winner.id);
    const k = 1 - Math.exp(-delta * 8);
    level.current += ((figure === undefined ? 0 : 1) - level.current) * k;
    rig.visible = level.current > 0.01;
    if (figure !== undefined) {
      rig.position.x += (figure.position.x - rig.position.x) * (level.current < 0.05 ? 1 : k);
      rig.position.z += (figure.position.z - rig.position.z) * (level.current < 0.05 ? 1 : k);
      tint.set("#fff4dc").lerp(figure.color, 0.35);
      assets.coneMaterial.uniforms["uColor"]?.value.copy(tint);
      assets.poolMaterial.uniforms["uColor"]?.value.copy(tint);
    }
    const coneLevel = assets.coneMaterial.uniforms["uLevel"];
    const poolLevel = assets.poolMaterial.uniforms["uLevel"];
    if (coneLevel !== undefined) coneLevel.value = level.current;
    if (poolLevel !== undefined) poolLevel.value = level.current;
  });
  return (
    <group ref={group} visible={false}>
      <mesh geometry={assets.cone} material={assets.coneMaterial} renderOrder={5} />
      <mesh geometry={assets.pool} material={assets.poolMaterial} renderOrder={4} />
    </group>
  );
}
