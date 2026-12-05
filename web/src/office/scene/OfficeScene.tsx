import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useReducer } from "react";
import { useOffice } from "../store";
import { BusContext, createBus, requestShot } from "./bus";
import { FOV, OPENING_VIEW } from "./camera/shots";
import { Director } from "./camera/Director";
import { SafeView } from "./camera/SafeView";
import { Floor } from "./Floor";
import { FloorDriver } from "./FloorDriver";
import { buildLayout } from "./layout";
import { START, stepQuality } from "./quality";
import "./scene.css";
import { Effects } from "./stage/Effects";
import { Stage, type Quality } from "./stage/Stage";
import { useFloorSource } from "./useFloorSource";

/**
 * The 3D trading floor. The run's timeline drives it: each frame the driver moves the replay clock on and
 * works out the floor's state, and every object reads it from the bus and moves itself, so React renders
 * only when minds arrive or leave. Quality steps down (and back up) with the frame rate.
 */

const MAX_DPR: Readonly<Record<Quality, number>> = { high: 2, medium: 1.5, low: 1 };

function useQuality() {
  const [{ quality }, step] = useReducer(stepQuality, START);
  const dpr = Math.min(MAX_DPR[quality], typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
  return { quality, dpr, decline: () => step(-1), incline: () => step(1) };
}

export function OfficeScene() {
  const { source, options, error } = useFloorSource();
  const layout = useMemo(() => buildLayout(source.desks), [source.desks]);
  const bus = useMemo(() => createBus(source, layout), [source, layout]);
  useEffect(() => {
    if (options.view === "balcony") requestShot(bus, { kind: "balcony" });
  }, [bus, options]);
  const { quality, dpr, decline, incline } = useQuality();
  return (
    <>
      <Canvas
        className="office-canvas"
        shadows="percentage"
        dpr={dpr}
        camera={{ fov: FOV, near: 0.5, far: 220, position: [...OPENING_VIEW.position] }}
        gl={{ antialias: false, stencil: false, powerPreference: "high-performance" }}
        onPointerMissed={() => useOffice.getState().select(null)}
      >
        <BusContext.Provider value={bus}>
          <PerformanceMonitor onDecline={decline} onIncline={incline} />
          <FloorDriver />
          <SafeView />
          <Stage quality={quality} />
          <Suspense fallback={null}>
            <Floor key={`${source.name}:${layout.slots.length}`} layout={layout} />
          </Suspense>
          <Director />
          <Effects quality={quality} />
        </BusContext.Provider>
      </Canvas>
      {error === null ? null : (
        <p className="floor-error" role="status">
          {error}
        </p>
      )}
    </>
  );
}
