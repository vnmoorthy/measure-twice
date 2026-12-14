import { useState } from "react";
import { useRun } from "../state/run";
import { FocusModal, FuturesGrid, HumanTruthModal } from "../components/Futures";
import { HashTicker } from "../components/LockCeremony";
import { LiveConsole, ObjectivePanel, SceneCard } from "../components/StageLeft";
import { ActionBar, DeliberationMeter, PredicateChips } from "../components/StageTop";
import { Card } from "../components/ui";

export default function Stage() {
  const { run } = useRun();
  const [truthOpen, setTruthOpen] = useState(false);
  return (
    <div className="relative z-10 flex min-h-0 flex-1 gap-4 overflow-auto p-4">
      <aside className="flex w-[320px] shrink-0 flex-col gap-3 min-[1400px]:w-[360px] 2xl:w-[400px]">
        <SceneCard />
        <ObjectivePanel />
        <LiveConsole />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-2">
        <Card ticks className="flex min-h-[60px] shrink-0 items-center justify-between gap-6 px-4 py-2.5">
          <PredicateChips run={run} />
          <DeliberationMeter run={run} />
        </Card>
        <ActionBar onTruth={() => setTruthOpen(true)} />
        {run?.lock && <HashTicker key={run.id} lock={run.lock} />}
        <FuturesGrid />
      </main>
      <FocusModal />
      <HumanTruthModal open={truthOpen} onClose={() => setTruthOpen(false)} />
    </div>
  );
}
