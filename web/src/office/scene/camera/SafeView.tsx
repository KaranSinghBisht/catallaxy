import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { PerspectiveCamera } from "three";
import { NO_INSETS, safeView, useSafeArea, type Insets, type SafeView as View } from "../../safeArea";
import { useBus, type FloorBus } from "../bus";
import { easeInsets } from "./insets";

/**
 * Fits the camera's frustum to the rectangle the panels leave clear (safeArea.ts): the camera takes the
 * clear rectangle's aspect and a view offset, so every shot is composed for what the viewer can see while
 * the room carries on under the frosted panels. When the panels change, the insets ease over about 0.4 s
 * (at once with reduced motion), so the picture slides rather than jumps. Runs right after the driver.
 */
/** Where the clear rectangle lies in the canvas's normalised device coordinates. */
function placeClear(clear: FloorBus["clear"], view: View): void {
  clear.left = -1 - (2 * view.offsetX) / view.width;
  clear.right = clear.left + (2 * view.fullWidth) / view.width;
  clear.top = 1 + (2 * view.offsetY) / view.height;
  clear.bottom = clear.top - (2 * view.fullHeight) / view.height;
}

export function SafeView() {
  const bus = useBus();
  const camera = useThree((three) => three.camera);
  const size = useThree((three) => three.size);
  const shown = useRef<Insets>(NO_INSETS);
  const applied = useRef("");

  useEffect(() => {
    // react-three-fiber would otherwise reset the aspect (and drop the offset) on every resize.
    camera.manual = true;
    applied.current = "";
    return () => {
      camera.manual = false;
    };
  }, [camera]);

  useFrame((_, delta) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    shown.current = easeInsets(
      shown.current,
      useSafeArea.getState().insets,
      still ? Infinity : delta,
    );
    const view = safeView(size, shown.current);
    const key = `${view.fullWidth}|${view.fullHeight}|${view.offsetX}|${view.offsetY}|${view.width}|${view.height}`;
    bus.viewport.width = view.fullWidth;
    bus.viewport.height = view.fullHeight;
    placeClear(bus.clear, view);
    if (key === applied.current) return;
    applied.current = key;
    camera.aspect = view.aspect;
    camera.setViewOffset(
      view.fullWidth,
      view.fullHeight,
      view.offsetX,
      view.offsetY,
      view.width,
      view.height,
    );
    camera.updateProjectionMatrix();
  }, -2.9);
  return null;
}
