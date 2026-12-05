import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef, type CSSProperties } from "react";
import { useBus } from "../bus";
import { BEAN } from "./beanKit";
import { bubbleKey, bubbleView, type BubbleView } from "./bubbleView";

/**
 * The bubble over a mind: a DOM element (crisp, and caught by screen recordings) that follows the mind.
 * It is rewritten only when the bubble changes, and always with textContent: thoughts, memos and tool
 * summaries are the minds' own words and are never parsed as HTML.
 */

const HEIGHT = BEAN.seatHeight + BEAN.top + 0.36;
const POP: Keyframe[] = [
  { opacity: 0, transform: "translateX(-50%) translateY(6px) scale(0.72)" },
  { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1)" },
];

function show(
  box: HTMLDivElement,
  tag: HTMLSpanElement,
  text: HTMLSpanElement,
  view: BubbleView | null,
): void {
  if (view === null) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.className = `mind-bubble mind-bubble--${view.kind} mind-bubble--${view.tone}`;
  tag.textContent = view.tag ?? "";
  tag.hidden = view.tag === null;
  text.textContent = view.text;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!still && typeof box.animate === "function")
    box.animate(POP, {
      duration: 260,
      easing: "cubic-bezier(0.2, 0.9, 0.3, 1.3)",
    });
}

export function MindTag({
  id,
  color,
}: {
  readonly id: string;
  readonly color: string;
}) {
  const bus = useBus();
  const box = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const last = useRef("");
  useFrame(() => {
    if (box.current === null || tag.current === null || text.current === null)
      return;
    const raw = bus.byId.get(id)?.bubble ?? null;
    // A thinking mind's "…" is drawn in 3D for everyone; only the few chosen minds write their thought out.
    const bubble =
      raw?.kind === "thought" && !bus.thoughts.has(id) ? null : raw;
    const key = bubbleKey(bubble);
    if (key === last.current) return;
    last.current = key;
    show(
      box.current,
      tag.current,
      text.current,
      bubble === null ? null : bubbleView(bubble, (other) => other),
    );
  });
  return (
    <Html
      position={[0, HEIGHT, 0]}
      zIndexRange={[30, 0]}
      pointerEvents="none"
      wrapperClass="mind-tag"
    >
      <div
        ref={box}
        className="mind-bubble"
        style={{ "--role": color } as CSSProperties}
        hidden
      >
        <span ref={tag} className="mind-bubble__tag" hidden />
        <span ref={text} className="mind-bubble__text" />
      </div>
    </Html>
  );
}
