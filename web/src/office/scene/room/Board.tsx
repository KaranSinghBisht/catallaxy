import { RoundedBox, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { BoxGeometry, Color, InstancedMesh, MeshBasicMaterial, Object3D } from "three";
import { useBus } from "../bus";
import { FONTS } from "../fonts";
import type { Layout } from "../layout";
import { PALETTE } from "../theme";
import { boardKey, boardText, PHASE_COLOR, PHASE_STRIP, type BoardText } from "./boardText";

/**
 * The big board on the back wall: the job's brief, the phase, the step, this step's bids with the winner
 * in gold, the latest finding, and the score once the checker has stamped it. Its text changes only when
 * the board's content does.
 */

interface TextMesh {
  text: string;
  color: string | number;
  sync(): void;
}

type SignKey = "header" | "phase" | "brief" | "step" | "winnerLine" | "bidLines" | "evidence" | "score";
type Signs = Record<SignKey, RefObject<TextMesh | null>>;

function setSign(mesh: TextMesh | null, text: string, color?: string): void {
  if (mesh === null) return;
  let dirty = false;
  if (mesh.text !== text) {
    mesh.text = text;
    dirty = true;
  }
  if (color !== undefined && mesh.color !== color) {
    mesh.color = color;
    dirty = true;
  }
  if (dirty) mesh.sync();
}

function writeBoard(signs: Signs, view: BoardText): void {
  setSign(signs.header.current, view.header);
  setSign(signs.phase.current, view.phase, view.phaseColor);
  setSign(signs.brief.current, view.brief);
  setSign(signs.step.current, view.step);
  setSign(signs.winnerLine.current, view.winnerLine);
  setSign(signs.bidLines.current, view.bidLines);
  setSign(signs.evidence.current, view.evidence);
  setSign(signs.score.current, view.score, view.scoreColor);
}

const LAMP_OFF = new Color("#24312c");

function PhaseLamps({ width, height, lit }: { readonly width: number; readonly height: number; readonly lit: RefObject<number> }) {
  const mesh = useRef<InstancedMesh>(null);
  const assets = useMemo(() => ({ lamp: new BoxGeometry(1, 1, 1), material: new MeshBasicMaterial({ toneMapped: false }) }), []);
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  const color = useMemo(() => new Color(), []);
  const shown = useRef(-1);
  useEffect(() => {
    const lamps = mesh.current;
    if (lamps === null) return;
    const dummy = new Object3D();
    const gap = 0.06;
    const each = (width - 0.6 - gap * (PHASE_STRIP.length - 1)) / PHASE_STRIP.length;
    PHASE_STRIP.forEach((_, i) => {
      dummy.position.set(-width / 2 + 0.3 + each / 2 + i * (each + gap), -height / 2 + 0.1, 0.012);
      dummy.scale.set(each, 0.05, 0.01);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);
      lamps.setColorAt(i, LAMP_OFF);
    });
    lamps.instanceMatrix.needsUpdate = true;
  }, [width, height]);
  useFrame(() => {
    const lamps = mesh.current;
    if (lamps === null || shown.current === lit.current) return;
    shown.current = lit.current;
    PHASE_STRIP.forEach((phase, i) => lamps.setColorAt(i, i < lit.current ? color.set(PHASE_COLOR[phase]).multiplyScalar(i === lit.current - 1 ? 1.9 : 0.8) : LAMP_OFF));
    if (lamps.instanceColor !== null) lamps.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[assets.lamp, assets.material, PHASE_STRIP.length]} />;
}

export function Board({ layout }: { readonly layout: Layout }) {
  const bus = useBus();
  const { center, width: W, height: H } = layout.anchors.board;
  const signs: Signs = {
    header: useRef<TextMesh>(null),
    phase: useRef<TextMesh>(null),
    brief: useRef<TextMesh>(null),
    step: useRef<TextMesh>(null),
    winnerLine: useRef<TextMesh>(null),
    bidLines: useRef<TextMesh>(null),
    evidence: useRef<TextMesh>(null),
    score: useRef<TextMesh>(null),
  };
  const shown = useRef("");
  const lit = useRef(0);
  useFrame(() => {
    const board = bus.floor.board;
    const key = boardKey(board);
    if (key === shown.current) return;
    shown.current = key;
    const view = boardText(board);
    lit.current = view.lit;
    writeBoard(signs, view);
  });
  const left = -W / 2 + 0.32;
  const right = W / 2 - 0.32;
  const top = H / 2 - 0.3;
  const ink = PALETTE.boardInk;
  const muted = PALETTE.boardMuted;
  return (
    <group position={[...center]}>
      <RoundedBox args={[W + 0.34, H + 0.34, 0.16]} radius={0.06} smoothness={3} position={[0, 0, -0.05]} castShadow>
        <meshStandardMaterial color="#27302d" roughness={0.5} metalness={0.2} />
      </RoundedBox>
      <mesh position={[0, 0, 0.032]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial color={PALETTE.board} toneMapped={false} />
      </mesh>
      <mesh position={[0, H / 2 - 0.035, 0.036]}>
        <planeGeometry args={[W, 0.07]} />
        <meshBasicMaterial color={new Color(PALETTE.hbar).multiplyScalar(1.6)} toneMapped={false} />
      </mesh>
      <group position={[0, 0, 0.04]}>
        <Text ref={signs.header} font={FONTS.mono} fontSize={0.16} letterSpacing={0.06} color={muted} anchorX="left" anchorY="middle" position={[left, top, 0]}>{" "}</Text>
        <Text ref={signs.phase} font={FONTS.mono} fontSize={0.2} letterSpacing={0.08} color={ink} anchorX="right" anchorY="middle" position={[right, top, 0]}>{" "}</Text>
        <Text ref={signs.brief} font={FONTS.sans} fontSize={0.205} lineHeight={1.28} maxWidth={5.0} color={ink} anchorX="left" anchorY="top" position={[left, top - 0.3, 0]}>{" "}</Text>
        <Text font={FONTS.mono} fontSize={0.12} letterSpacing={0.1} color={muted} anchorX="left" anchorY="middle" position={[left, -H / 2 + 0.86, 0]}>STEP</Text>
        <Text ref={signs.step} font={FONTS.mono} fontSize={0.56} color={ink} anchorX="left" anchorY="middle" position={[left - 0.02, -H / 2 + 0.48, 0]}>{" "}</Text>
        <Text ref={signs.evidence} font={FONTS.mono} fontSize={0.13} color={muted} maxWidth={4.4} anchorX="left" anchorY="middle" position={[left + 0.75, -H / 2 + 0.4, 0]}>{" "}</Text>
        <Text font={FONTS.mono} fontSize={0.12} letterSpacing={0.1} color={muted} anchorX="left" anchorY="middle" position={[right - 2.45, top - 0.32, 0]}>BIDS · HBAR</Text>
        <Text ref={signs.winnerLine} font={FONTS.mono} fontSize={0.17} color={PALETTE.gold} anchorX="left" anchorY="top" position={[right - 2.45, top - 0.5, 0]}>{" "}</Text>
        <Text ref={signs.bidLines} font={FONTS.mono} fontSize={0.17} lineHeight={1.3} color={ink} anchorX="left" anchorY="top" position={[right - 2.45, top - 0.74, 0]}>{" "}</Text>
        <Text ref={signs.score} font={FONTS.mono} fontSize={0.5} color={ink} anchorX="right" anchorY="middle" position={[right, -H / 2 + 0.48, 0]}>{" "}</Text>
      </group>
      <PhaseLamps width={W} height={H} lit={lit} />
    </group>
  );
}
