import { useEffect, useRef, useState } from "react";
import type { RunData } from "../data/loadRun";
import { MIRROR_BASES } from "../lib/format";
import { applyPage, emptyLive, nextDelay, type LiveState, type TopicName } from "../mirror/live";
import { readTopic } from "../mirror/topics";

/**
 * Live mode: polls the run's three topics on the mirror node and folds new messages into a
 * LiveState. Failures back off (doubling to a minute); a hidden tab waits.
 */

export type LiveStatus = "off" | "unavailable" | "connecting" | "live" | "backing-off";

export interface LiveFeed {
  readonly state: LiveState;
  readonly status: LiveStatus;
  readonly error: string | null;
  readonly checkedAt: Date | null;
}

const TOPICS: readonly TopicName[] = ["jobs", "steps", "lineage"];
const STEADY_MS = 5_000;
const CATCH_UP_MS = 400;

export function useLiveFeed(run: RunData, enabled: boolean): LiveFeed {
  const topics = run.deployment?.topics ?? null;
  const [feed, setFeed] = useState<LiveFeed>({ state: emptyLive, status: "off", error: null, checkedAt: null });
  const stateRef = useRef<LiveState>(emptyLive);

  useEffect(() => {
    stateRef.current = emptyLive;
    if (!enabled) {
      setFeed({ state: emptyLive, status: "off", error: null, checkedAt: null });
      return;
    }
    if (topics === null) {
      setFeed({ state: emptyLive, status: "unavailable", error: "This run was published without its deployment file, so the topics are not known.", checkedAt: null });
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = STEADY_MS;
    const mirrorBase = MIRROR_BASES[run.network];

    const poll = async (): Promise<void> => {
      if (document.hidden) {
        timer = setTimeout(() => void poll(), STEADY_MS);
        return;
      }
      try {
        let caughtUp = true;
        for (const topic of TOPICS) {
          const page = await readTopic({ mirrorBase, topic: topics[topic], after: stateRef.current.cursors[topic], signal: controller.signal });
          stateRef.current = applyPage(stateRef.current, topic, page, run.name);
          caughtUp = caughtUp && page.complete;
        }
        delay = nextDelay(delay, true, { steady: STEADY_MS });
        setFeed({ state: stateRef.current, status: "live", error: null, checkedAt: new Date() });
        timer = setTimeout(() => void poll(), caughtUp ? delay : CATCH_UP_MS);
      } catch (error) {
        if (controller.signal.aborted) return;
        delay = nextDelay(delay, false, { steady: STEADY_MS });
        const message = error instanceof Error ? error.message : "The mirror node could not be read.";
        setFeed((previous) => ({ ...previous, state: stateRef.current, status: "backing-off", error: `${message}. Trying again in ${Math.round(delay / 1000)} seconds.` }));
        timer = setTimeout(() => void poll(), delay);
      }
    };

    setFeed((previous) => ({ ...previous, status: "connecting", error: null }));
    void poll();
    return () => {
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [enabled, topics, run.name, run.network]);

  return feed;
}
