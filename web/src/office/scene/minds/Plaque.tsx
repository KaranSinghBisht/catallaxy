import { Text } from "@react-three/drei";
import type { MindInfo } from "../../timeline/types";
import type { Seat } from "../bus";
import { FONTS } from "../fonts";
import { DESK } from "../layout";
import { safeGlyphs } from "../text";

/** The name plate on a mind's desk: its id large, and the rest of its ENS name beneath when it has one. */
export function Plaque({ seat, info }: { readonly seat: Seat; readonly info: MindInfo }) {
  const [x, , z] = seat.slot.seat;
  const [px, py, pz] = DESK.plaque;
  const name = info.ensName ?? "";
  const suffix = name.startsWith(`${info.id}.`) ? name.slice(info.id.length) : name;
  return (
    <group position={[x + px, py, z + pz + 0.017]}>
      <Text font={FONTS.mono} fontSize={0.05} color="#f8f0e1" anchorX="center" anchorY="middle" position={[0, suffix === "" ? 0 : 0.016, 0]}>
        {safeGlyphs(info.id)}
      </Text>
      {suffix === "" ? null : (
        <Text font={FONTS.mono} fontSize={0.023} color="#e6d3b3" anchorX="center" anchorY="middle" position={[0, -0.026, 0]} maxWidth={0.58}>
          {safeGlyphs(suffix)}
        </Text>
      )}
    </group>
  );
}
