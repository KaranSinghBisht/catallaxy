import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, CylinderGeometry, InstancedMesh, MeshStandardMaterial, Object3D } from "three";
import type { CoinFlight } from "../../timeline/now";
import { useBus } from "../bus";
import { smooth } from "../minds/motion";
import { PALETTE } from "../theme";
import { arcPoint, streamLength, trailProgress } from "./arcs";
import { hashscanUrl, partyPoint } from "./parties";

/**
 * Coins in flight between the minds, the house's vault and the client's office, one instanced mesh for all
 * of them. A payment is a short stream of spinning coins along an arc; coins undoing a void job's bids fly
 * in brick. Clicking a coin opens its transfer on HashScan.
 */

const CAPACITY = 160;
const GOLD = new Color(PALETTE.gold).multiplyScalar(1.05);
const UNDO = new Color(PALETTE.brick);

export function CoinFlights() {
  const bus = useBus();
  const mesh = useRef<InstancedMesh>(null);
  const flights = useRef<(CoinFlight | null)[]>([]);
  const assets = useMemo(
    () => ({
      coin: new CylinderGeometry(0.11, 0.11, 0.032, 22),
      material: new MeshStandardMaterial({ color: "#ffffff", metalness: 0.8, roughness: 0.28, emissive: PALETTE.goldDeep, emissiveIntensity: 0.25 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(assets).forEach((asset) => asset.dispose()), [assets]);
  const dummy = useMemo(() => new Object3D(), []);

  useFrame(() => {
    const coins = mesh.current;
    if (coins === null) return;
    let n = 0;
    for (const flight of bus.floor.coins) {
      const from = partyPoint(bus, flight.from);
      const to = partyPoint(bus, flight.to);
      const stream = streamLength(flight.amount, bus.source.coinUnit);
      for (let i = 0; i < stream && n < CAPACITY; i++) {
        const progress = trailProgress(flight.progress, i);
        if (progress === null) continue;
        const [x, y, z] = arcPoint(from, to, progress);
        dummy.position.set(x, y, z);
        dummy.rotation.set(Math.PI / 2 - 0.5, bus.clock * 9 + i, 0.3);
        dummy.scale.setScalar(smooth(0, 0.08, progress) * (1 - 0.5 * smooth(0.94, 1, progress)));
        dummy.updateMatrix();
        coins.setMatrixAt(n, dummy.matrix);
        coins.setColorAt(n, flight.id.includes(":undo:") ? UNDO : GOLD);
        flights.current[n++] = flight;
      }
    }
    flights.current.length = n;
    coins.count = n;
    coins.instanceMatrix.needsUpdate = true;
    if (coins.instanceColor !== null) coins.instanceColor.needsUpdate = true;
  });

  const flightAt = (event: ThreeEvent<PointerEvent | MouseEvent>): CoinFlight | null =>
    event.instanceId === undefined ? null : (flights.current[event.instanceId] ?? null);

  return (
    <instancedMesh
      ref={mesh}
      args={[assets.coin, assets.material, CAPACITY]}
      count={0}
      frustumCulled={false}
      onClick={(event) => {
        const transaction = flightAt(event)?.transaction;
        if (transaction === null || transaction === undefined) return;
        event.stopPropagation();
        window.open(hashscanUrl(bus.source.network, transaction), "_blank", "noopener,noreferrer");
      }}
      onPointerOver={(event) => {
        if (flightAt(event)?.transaction) document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    />
  );
}
