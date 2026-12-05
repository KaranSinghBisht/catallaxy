import { Outlines } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { Color, Vector3, type Group, type Mesh } from "three";
import { colorOf } from "../../pits";
import { useOffice } from "../../store";
import type { MindInfo } from "../../timeline/types";
import { useBus, type Figure, type Seat } from "../bus";
import { PALETTE } from "../theme";
import { BEAN, beanKit, beanMaterials } from "./beanKit";
import { MindTag } from "./MindTag";
import { motionFor, seedOf } from "./motion";
import { Plaque } from "./Plaque";
import {
  blink,
  easeMotion,
  newRigState,
  poseRig,
  publish,
  type RigParts,
} from "./rig";

/**
 * One mind: a bean in its role's colour that breathes at its desk, thinks, bids with a paddle, turns to its
 * monitor to act, cheers, slumps, and hops in from the lift or out with a box. Driven each frame from the
 * bus, without React; clicking it selects it.
 */

interface Props {
  readonly info: MindInfo;
  readonly seat: Seat;
}

function useFigure(info: MindInfo, seat: Seat): Figure {
  const bus = useBus();
  const figure = useMemo<Figure>(
    () => ({
      id: info.id,
      slot: seat.slot.index,
      color: new Color(colorOf(info.role)),
      position: new Vector3(...seat.slot.seat),
      headY: 0,
      dots: 0,
      glow: 0,
      screen: 0,
      opacity: 0,
      seated: false,
    }),
    [info, seat],
  );
  useEffect(() => {
    bus.figures.set(info.id, figure);
    return () => {
      if (bus.figures.get(info.id) === figure) bus.figures.delete(info.id);
    };
  }, [bus, info.id, figure]);
  return figure;
}

type PartRefs = {
  readonly [K in keyof RigParts]: RefObject<RigParts[K] | null>;
};

/** The rig's parts once React has mounted all of them, else null. */
function collect(refs: PartRefs): RigParts | null {
  const { root, body, head, armL, armR, paddle, box, eyes } = refs;
  if (
    !root.current ||
    !body.current ||
    !head.current ||
    !armL.current ||
    !armR.current ||
    !paddle.current ||
    !box.current ||
    !eyes.current
  )
    return null;
  return {
    root: root.current,
    body: body.current,
    head: head.current,
    armL: armL.current,
    armR: armR.current,
    paddle: paddle.current,
    box: box.current,
    eyes: eyes.current,
  };
}

function useSelectHandlers(id: string) {
  return useMemo(
    () => ({
      onClick: (event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        useOffice.getState().select(id);
      },
      onPointerOver: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        document.body.style.cursor = "pointer";
      },
      onPointerOut: () => {
        document.body.style.cursor = "";
      },
    }),
    [id],
  );
}

export function Mind({ info, seat }: Props) {
  const bus = useBus();
  const kit = beanKit();
  const color = colorOf(info.role);
  const materials = useMemo(() => beanMaterials(color), [color]);
  useEffect(
    () => () => materials.all.forEach((material) => material.dispose()),
    [materials],
  );
  const figure = useFigure(info, seat);
  const selected = useOffice((state) => state.selected === info.id);
  const handlers = useSelectHandlers(info.id);
  const seed = useMemo(() => seedOf(info.id), [info.id]);
  const state = useRef(newRigState()).current;
  const refs: PartRefs = {
    root: useRef<Group>(null),
    body: useRef<Group>(null),
    head: useRef<Group>(null),
    armL: useRef<Group>(null),
    armR: useRef<Group>(null),
    paddle: useRef<Group>(null),
    box: useRef<Mesh>(null),
    eyes: useRef<Mesh>(null),
  };

  const parts = useRef<RigParts | null>(null);
  useFrame((_, delta) => {
    const now = bus.byId.get(info.id);
    parts.current ??= collect(refs);
    if (now === undefined || parts.current === null) return;
    easeMotion(
      state,
      motionFor(now.pose, now.progress, bus.clock, seed),
      Math.min(delta, 0.1),
    );
    const base = poseRig(
      parts.current,
      state,
      seat,
      delta,
      blink(bus.clock, seed),
    );
    for (const material of materials.all)
      material.opacity = state.motion.opacity;
    publish(figure, state, base);
  }, -2);

  const outline = selected ? (
    <Outlines thickness={0.028} color={PALETTE.hbar} />
  ) : null;
  return (
    <>
      <group ref={refs.root} {...handlers}>
        <group ref={refs.body}>
          <mesh geometry={kit.body} material={materials.body} castShadow>
            {outline}
          </mesh>
          <group
            ref={refs.armL}
            position={[BEAN.bodyRadius - 0.02, BEAN.shoulderY, 0]}
            rotation-z={0.22}
          >
            <mesh geometry={kit.arm} material={materials.arm} />
          </group>
          <group
            ref={refs.armR}
            position={[-BEAN.bodyRadius + 0.02, BEAN.shoulderY, 0]}
            rotation-z={-0.22}
          >
            <mesh geometry={kit.arm} material={materials.arm} />
            <group ref={refs.paddle} position={[0, -0.28, 0]} visible={false}>
              <mesh geometry={kit.paddle} material={materials.props} />
            </group>
          </group>
          <group ref={refs.head} position={[0, BEAN.headY, 0]}>
            <mesh geometry={kit.head} material={materials.head} castShadow>
              {outline}
            </mesh>
            <mesh
              ref={refs.eyes}
              geometry={kit.eyes}
              material={materials.face}
            />
            <mesh geometry={kit.blush} material={materials.blush} />
          </group>
          <mesh
            ref={refs.box}
            geometry={kit.box}
            material={materials.props}
            position={[0, 0.46, 0.34]}
            visible={false}
          />
        </group>
        <MindTag id={info.id} color={color} />
      </group>
      <Plaque seat={seat} info={info} />
    </>
  );
}
