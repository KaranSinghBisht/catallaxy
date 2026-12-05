import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { PALETTE } from "../theme";

/**
 * The light and air around the diorama: a soft gradient behind it, warm daylight from the front left with
 * soft shadows, and an environment built from a few light panels (no HDRI is downloaded).
 */

export type Quality = "high" | "medium" | "low";

/** The backdrop: a vertical gradient, drawn once into a small canvas. */
function useGradientBackground(): void {
  const scene = useThree((state) => state.scene);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context === null) return null;
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, PALETTE.backdropTop);
    gradient.addColorStop(1, PALETTE.backdropBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const made = new CanvasTexture(canvas);
    made.colorSpace = SRGBColorSpace;
    return made;
  }, []);
  useEffect(() => {
    if (texture === null) return;
    const previous = scene.background;
    scene.background = texture;
    return () => {
      scene.background = previous;
      texture.dispose();
    };
  }, [scene, texture]);
}

function Daylight({ quality }: { readonly quality: Quality }) {
  const size = quality === "high" ? 2048 : 1024;
  return (
    <directionalLight
      castShadow
      position={[-11, 24, 15]}
      intensity={2.5}
      color="#fff2dd"
      shadow-mapSize={[size, size]}
      shadow-bias={-0.0003}
      shadow-normalBias={0.03}
      shadow-radius={quality === "low" ? 2 : 4}
    >
      <orthographicCamera attach="shadow-camera" args={[-20, 20, 17, -17, 1, 70]} />
    </directionalLight>
  );
}

/** Image-based light from soft panels: a big sky panel overhead, warm and cool fills, a rim from behind. */
function Panels() {
  return (
    <Environment frames={1} resolution={256} environmentIntensity={0.55}>
      <color attach="background" args={["#efe9df"]} />
      <Lightformer form="rect" intensity={2.4} color="#ffffff" position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[26, 18, 1]} />
      <Lightformer form="rect" intensity={1.4} color="#ffe9cf" position={[-14, 6, 12]} target={[0, 0, 0]} scale={[12, 6, 1]} />
      <Lightformer form="rect" intensity={0.9} color="#dfeefc" position={[16, 5, 4]} target={[0, 0, 0]} scale={[10, 5, 1]} />
      <Lightformer form="ring" intensity={1.2} color="#ffffff" position={[4, 7, -14]} target={[0, 0, 0]} scale={6} />
    </Environment>
  );
}

export function Stage({ quality }: { readonly quality: Quality }) {
  useGradientBackground();
  return (
    <>
      <hemisphereLight args={["#fffaf1", "#d8c9b1", 0.5]} />
      <Daylight quality={quality} />
      <Panels />
      <ContactShadows position={[0, -0.62, 0]} scale={[38, 30]} opacity={0.32} blur={2.6} far={4} resolution={512} frames={1} color="#3b3226" />
    </>
  );
}
