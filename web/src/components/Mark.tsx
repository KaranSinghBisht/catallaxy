const NODES = 12;
const STEP = 5;
const RADIUS = 40;

/** Where mind `k` sits on the ring, in a 100 by 100 box, the first at the top. */
function point(k: number): readonly [number, number] {
  const angle = (k / NODES) * Math.PI * 2 - Math.PI / 2;
  return [50 + RADIUS * Math.cos(angle), 50 + RADIUS * Math.sin(angle)];
}

const fixed = (value: number): string => value.toFixed(2);

/**
 * Catallaxy's mark: twelve minds on a ring, each trading with the one five places round. The chords never
 * cross the middle, so the centre, where a manager would sit, stays empty.
 */
export function Mark({ className }: { readonly className?: string }) {
  const ring = Array.from({ length: NODES }, (_, k) => k);
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" aria-hidden="true">
      {ring.map((k) => {
        const [x1, y1] = point(k);
        const [x2, y2] = point(k + STEP);
        return <line key={`chord-${k}`} x1={fixed(x1)} y1={fixed(y1)} x2={fixed(x2)} y2={fixed(y2)} stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" opacity="0.85" />;
      })}
      {ring.map((k) => {
        const [x, y] = point(k);
        return <circle key={`mind-${k}`} cx={fixed(x)} cy={fixed(y)} r="6.4" fill={k % 3 === 0 ? "var(--accent)" : "currentColor"} />;
      })}
    </svg>
  );
}
