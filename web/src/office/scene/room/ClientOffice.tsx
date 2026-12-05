import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { BoxGeometry, MeshStandardMaterial, type BufferGeometry, type Group, type Mesh } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { useBus } from "../bus";
import { arcPoint } from "../coins/arcs";
import { FONTS } from "../fonts";
import { merge, paint, place } from "../geometry";
import type { Layout, Vec3 } from "../layout";
import { smooth } from "../minds/motion";
import { PALETTE } from "../theme";
import { Figurine } from "./Figurine";

/**
 * The client's glass office in the back-right corner. The reporter's memo flies in as a sheet of paper and
 * lands in the in-tray; when the checker scores the job the client hops for a good one and droops for a
 * poor one.
 */

const GLASS_HEIGHT = 2.6;

function frameGeometry(min: readonly [number, number], max: readonly [number, number]): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const post = (x: number, z: number) => place(new BoxGeometry(0.07, GLASS_HEIGHT, 0.07), [x, GLASS_HEIGHT / 2, z]);
  for (const x of [min[0], min[0] + 0.7, min[0] + 1.6, max[0] - 1.6, max[0]]) parts.push(post(x, max[1]));
  for (const z of [min[1] + 0.15, (min[1] + max[1]) / 2]) parts.push(post(min[0], z));
  parts.push(place(new BoxGeometry(max[0] - min[0], 0.08, 0.08), [(min[0] + max[0]) / 2, GLASS_HEIGHT, max[1]]));
  parts.push(place(new BoxGeometry(0.08, 0.08, max[1] - min[1]), [min[0], GLASS_HEIGHT, (min[1] + max[1]) / 2]));
  return merge(parts);
}

/** Glass on the office's two open sides, leaving a doorway at the front's left end. */
function glassGeometry(min: readonly [number, number], max: readonly [number, number]): BufferGeometry {
  const front = max[0] - (min[0] + 1.6);
  return merge([
    place(new BoxGeometry(front, GLASS_HEIGHT - 0.1, 0.02), [min[0] + 1.6 + front / 2, GLASS_HEIGHT / 2, max[1]]),
    place(new BoxGeometry(0.02, GLASS_HEIGHT - 0.1, max[1] - min[1]), [min[0], GLASS_HEIGHT / 2, (min[1] + max[1]) / 2]),
  ]);
}

function deskGeometry(): BufferGeometry {
  return merge([
    paint(place(new RoundedBoxGeometry(1.7, 0.07, 0.8, 2, 0.025), [0, 0.76, 0]), PALETTE.woodDark),
    paint(place(new BoxGeometry(1.6, 0.7, 0.05), [0, 0.38, 0.33]), PALETTE.wood),
    paint(place(new BoxGeometry(0.05, 0.72, 0.7), [-0.78, 0.36, 0]), PALETTE.wood),
    paint(place(new BoxGeometry(0.05, 0.72, 0.7), [0.78, 0.36, 0]), PALETTE.wood),
    paint(place(new BoxGeometry(0.34, 0.04, 0.26), [-0.55, 0.815, 0.12]), "#f6f3ec"),
  ]);
}

/** The memo in flight from the reporter writing it to the client's in-tray. */
function useMemoFlight(paper: RefObject<Mesh | null>, inbox: Vec3) {
  const bus = useBus();
  useFrame(() => {
    const sheet = paper.current;
    if (sheet === null) return;
    const writer = bus.floor.minds.find((mind) => mind.pose === "writing" && mind.bubble?.kind === "memo");
    const figure = writer === undefined ? undefined : bus.figures.get(writer.id);
    const flight = writer === undefined ? 0 : smooth(0.45, 0.95, writer.progress);
    sheet.visible = figure !== undefined && flight > 0 && flight < 1;
    if (!sheet.visible || figure === undefined) return;
    const from: Vec3 = [figure.position.x, figure.headY + 0.1, figure.position.z];
    const [x, y, z] = arcPoint(from, inbox, flight);
    sheet.position.set(x, y, z);
    sheet.rotation.set(-0.4 + flight * 0.4, flight * 6, Math.sin(flight * 9) * 0.3);
  });
}

/** The client's mood: a hop for a score of a half or more, a droop below. */
function useClientMood(client: RefObject<Group | null>) {
  const bus = useBus();
  useFrame(() => {
    const figure = client.current;
    if (figure === null) return;
    const { phase, scoreBp } = bus.floor.board;
    const scoring = phase === "score" && scoreBp !== null;
    const happy = scoring && scoreBp >= 5_000;
    const hop = happy ? Math.abs(Math.sin(bus.clock * 7)) * 0.22 : 0;
    figure.position.y = hop;
    figure.rotation.x = scoring && !happy ? 0.28 : 0;
  });
}

export function ClientOffice({ layout }: { readonly layout: Layout }) {
  const { min, max, desk, person, inbox } = layout.anchors.client;
  const paper = useRef<Mesh>(null);
  const client = useRef<Group>(null);
  const assets = useMemo(
    () => ({
      frame: frameGeometry(min, max),
      glass: glassGeometry(min, max),
      desk: deskGeometry(),
      sheet: new BoxGeometry(0.24, 0.006, 0.32),
      aluminium: new MeshStandardMaterial({ color: "#c9ced4", metalness: 0.7, roughness: 0.3 }),
      glassMaterial: new MeshStandardMaterial({ color: PALETTE.glass, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false }),
      painted: new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
      paperMaterial: new MeshStandardMaterial({ color: "#fffdf6", roughness: 0.7 }),
    }),
    [min, max],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  useMemoFlight(paper, inbox);
  useClientMood(client);
  return (
    <group>
      <mesh geometry={assets.frame} material={assets.aluminium} castShadow />
      <mesh geometry={assets.glass} material={assets.glassMaterial} renderOrder={2} />
      <mesh geometry={assets.desk} material={assets.painted} position={[...desk]} castShadow receiveShadow />
      <group position={[...person]}>
        <group ref={client}>
          <Figurine color="#56637a" accent={PALETTE.gold} seated />
        </group>
      </group>
      <mesh ref={paper} geometry={assets.sheet} material={assets.paperMaterial} visible={false} />
      <Text font={FONTS.mono} fontSize={0.2} letterSpacing={0.24} color="#3f6b72" anchorX="center" anchorY="middle" position={[(min[0] + 1.6 + max[0]) / 2, 2.25, max[1] + 0.02]}>
        THE CLIENT
      </Text>
    </group>
  );
}
