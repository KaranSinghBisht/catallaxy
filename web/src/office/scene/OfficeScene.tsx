import { Canvas } from "@react-three/fiber";

/** The 3D floor. A placeholder until the scene is built. */
export function OfficeScene() {
  return (
    <Canvas className="office-canvas" shadows="percentage" camera={{ position: [12, 12, 12], fov: 30 }}>
      <ambientLight intensity={0.8} />
      <mesh>
        <boxGeometry />
        <meshStandardMaterial color="#0b7a53" />
      </mesh>
    </Canvas>
  );
}
