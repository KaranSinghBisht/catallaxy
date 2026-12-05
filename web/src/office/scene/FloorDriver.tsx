import { useFrame } from "@react-three/fiber";
import { useOffice } from "../store";
import { useBus } from "./bus";

/**
 * The first thing every frame: moves the replay clock on (the store's, or the fixture's own), works out the
 * FloorState for the new instant and puts it on the bus for everything else drawn this frame.
 */
export function FloorDriver() {
  const bus = useBus();
  useFrame((state, delta) => {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    bus.clock += dt;
    bus.viewport.width = state.size.width;
    bus.viewport.height = state.size.height;
    let t: number;
    if (bus.source.ownClock) {
      bus.fixtureT = bus.source.duration > 0 ? (bus.fixtureT + dt) % bus.source.duration : 0;
      t = bus.fixtureT;
    } else {
      useOffice.getState().advance(dt);
      t = useOffice.getState().t;
    }
    const floor = bus.source.stateAt(t);
    bus.floor = floor;
    bus.byId.clear();
    for (const mind of floor.minds) bus.byId.set(mind.id, mind);
  }, -3);
  return null;
}
