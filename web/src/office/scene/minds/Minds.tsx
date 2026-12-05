import { useFrame } from "@react-three/fiber";
import { useRef, useState } from "react";
import type { MindNow } from "../../timeline/now";
import type { MindId } from "../../timeline/types";
import { useBus } from "../bus";
import { Mind } from "./Mind";

/**
 * The minds on the floor. React renders one <Mind> per mind present, and re-renders only when someone
 * arrives or leaves; everything else each mind does is driven per frame from the bus.
 */

function sameIds(minds: readonly MindNow[], ids: readonly MindId[]): boolean {
  if (minds.length !== ids.length) return false;
  for (let i = 0; i < ids.length; i++) if (minds[i]?.id !== ids[i]) return false;
  return true;
}

export function Minds() {
  const bus = useBus();
  const [ids, setIds] = useState<readonly MindId[]>(() => bus.floor.minds.map((mind) => mind.id));
  const shown = useRef(ids);
  useFrame(() => {
    if (sameIds(bus.floor.minds, shown.current)) return;
    shown.current = bus.floor.minds.map((mind) => mind.id);
    setIds(shown.current);
  }, -2.5);
  return (
    <group>
      {ids.map((id) => {
        const info = bus.source.minds.get(id);
        const seat = bus.seats.get(id);
        return info === undefined || seat === undefined ? null : <Mind key={id} info={info} seat={seat} />;
      })}
    </group>
  );
}
