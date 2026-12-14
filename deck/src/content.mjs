// The spoken script: one source for PowerPoint speaker notes, the HTML presenter
// overlay (press N) and STORYBOARD.md. Numbers come from the metrics snapshot.

export function script(d) {
  const f = d.fmt.frac;
  const P = d.fmt.pct;
  const of = (o) => `${o.correct ?? o.success} of ${o.total}`;
  const parts = [];
  if (d.gated && d.photo && d.photo.scope === "committed")
    parts.push(`When the gate commits, PAN 2 is right ${of(d.gated)}. Photo-only, on the same plans: ${d.photo.correct}.`);
  else if (d.gated) parts.push(`When the gate commits, PAN 2 is right ${of(d.gated)}.`);
  if (d.single) parts.push(d.singleBeatsBaselines
    ? `Even one dream alone beats the baselines: ${of(d.single)}.`
    : `One dream alone, ${of(d.single)}: no better than the baselines.`);
  if (d.baseRate && d.baseRate.correct / d.baseRate.total >= 0.75) parts.push(`Most plans pass, so "always GO" is tough to beat at this n.`);
  if (d.consensusContrast) parts.push(`But when the dreams disagree, they're right only ${of(d.disagree)}, so the gate asks a human.`);
  else parts.push(`The gate asked a human on ${d.coverage.asked} of ${d.coverage.total}.`);
  parts.push(`And the judge matches exact physics ${of(d.judge)}.`);
  let resultsLine = parts.join(" ");
  if (d.safetyStory) {
    const sf = d.safety;
    resultsLine = `${sf.real_failures} of these plans really broke the rule. The PAN 2 gate let ${sf.gate.let_through} of them through: it blocked ${sf.gate.blocked} and asked a human on ${sf.gate.asked}. ` +
      `Photo-only would have let ${sf.photo_only.let_through} through. When PAN 2 says GO, reality agrees ${sf.go_precision.pan2.correct} of ${sf.go_precision.pan2.total}. ` +
      `The price: it's cautious. It asks on ${Math.round(sf.asked_rate * 100)} percent of plans, and on raw accuracy it trails the baselines. A brake, not yet a predictor. And the judge matches exact physics ${of(d.judge)}.`;
  }

  return [
    {
      n: 1, name: "Title", dur: 12,
      screen: "Title: Simulate twice. Act once. Two PAN 2 dreams appear, the PREDICTIONS LOCKED stamp slams down, then the two physics realities appear under it.",
      say: "Before a robot does something it can't undo, it should ask one question: what happens if I do this? Measure Twice asks PAN 2. Then it checks whether PAN 2 was right.",
      action: "Stand still and let the stamp land (about 1.5 s) before you speak the second sentence.",
      transition: "And that question matters most when you can't take the action back.",
    },
    {
      n: 2, name: "The problem", dur: 20,
      screen: "Three cards for irreversible actions (robots, labs, homes). PAN 2's own benchmark counts up: 75% of steps, 34% of full plans.",
      say: "Robots, labs, homes: the costly mistakes are the ones you can't undo. IFM built PAN 2 for planning, not pretty video. But by IFM's own numbers, PAN 2 gets 75% of plan steps right, and only 34% of full plans. So the question isn't whether it can dream. It's when to trust the dream.",
      action: "Point at the 34% as it lands.",
      transition: "Here's how we find out, on every single decision.",
    },
    {
      n: 3, name: "The idea", dur: 23,
      screen: "The six-step loop builds left to right: Imagine, Judge, Gate, LOCK, Referee, Ledger. A pulse runs along it.",
      say: "Claude proposes four different plans. FastPAN2 dreams each one twice: eight futures. A blind judge from another model family watches the dreams without seeing the plan. The gate says GO, BLOCK, or, when the dreams disagree, ASK. Then every prediction is hash-locked before anything moves, and a physics referee runs all four plans.",
      action: "Tap each node as you name it. Pause on LOCK.",
      transition: "Let me show you a real run.",
    },
    {
      n: 4, name: "Live demo moment", dur: 39,
      screen: `Dream-vs-reality 2x2 video from run ${d.hero.runId}, plus live app. Plan D is called out: PAN 2 imagined the cup clipping the blue ball; in reality the ball rolled off the table.`,
      say: `This is a real run. [switch to the app] Four plans stream in from FastPAN2. This scene was rehearsed, so it replays instantly from our cache. [L] Predictions locked. [A] Now physics runs all four. [back to the deck] Plans A and C were GO, and reality passed both. Now look at plan D. PAN 2 imagined the cup clipping the blue ball, but its two dreams disagreed about what happened next. So the gate didn't commit. It asked. In reality, the ball rolled right off the table. That's the point: it knew when not to trust its own dream.`,
      action: "Cmd-Tab to the live app (http://localhost:8000). Press R (rehearse, cached), then L (lock: the stamp slams), then A (act: all four realities). Don't wait for the reality renders: Cmd-Tab back to the deck and narrate over the video. If the app or Wi-Fi fails, stay on this slide. The video is the same run.",
      transition: "What makes this honest is how it's built.",
    },
    {
      n: 5, name: "Architecture", dur: 20,
      screen: "The architecture diagram, with a pulse running from Scene through FastPAN2, Gate, LOCK, Referee and Ledger to the Break Report. Five engineering callouts underneath.",
      say: "One ActionSpec compiles into both the PAN 2 caption and the robot's trajectory, so PAN 2 dreams the exact action that runs. Captions are outcome-free (a linter bans words like \"falls\") and schema-checked. A token bucket and a content-addressed cache keep us inside Reactor's rate limit.",
      action: "Follow the pulse with your hand as it turns the corner at LOCK.",
      transition: "And this only works because of what PAN 2 is.",
    },
    {
      n: 6, name: "Why PAN 2", dur: 15,
      screen: "Raw, unedited PAN 2 clip on loop. A real compiled caption where only the action line is highlighted. Three reasons on the left.",
      say: "Why PAN 2? Timed, structured captions let us freeze the scene and change only the action: a controlled experiment. First-frame conditioning starts every dream from the real scene. And FastPAN2 makes eight futures per decision affordable.",
      action: "Gesture to the highlighted action line: that's the only line that changes between plans.",
      transition: "So, does it work? Here's the live scoreboard.",
    },
    {
      n: 7, name: "Results", dur: 23,
      screen: `Live scoreboard from the ${d.snapshotStr} snapshot: ${d.n} graded plans across ${d.nRuns} runs, with Wilson 95% intervals. ${d.predictors.map((p) => `${p.label}${p.scope === "committed" ? " (committed plans)" : ""} ${f(p)}`).join(", ")}. Tiles on the right for coverage, judge validity and selection.`,
      say: `Small n, so we show counts. ${resultsLine}`,
      action: "Don't oversell. Say \"small n\" out loud. Judges respect it.",
      transition: "And because we grade everything, we know exactly where PAN 2 breaks.",
    },
    {
      n: 8, name: "Where PAN 2 breaks", dur: 13,
      screen: `Four real failure clips loop: approach-side drift, block tower morphing, spontaneous motion, contact chain. Break counts by type (${d.breaks.total} flagged dreams).`,
      say: `${d.breaks.total} flagged dreams so far: towers that morph, cups that move on their own, pushes from the wrong side. Every one is logged with its clip. It's an open evaluation set for IFM.`,
      action: "Look at the IFM judges on \"open evaluation set\".",
      transition: "So who needs this?",
    },
    {
      n: 9, name: "Impact & what's next", dur: 10,
      screen: "Who uses it (robot teams, sim-to-real eval, IFM red-teaming), the roadmap, and the SDK one-liner.",
      say: "It's a preflight check for anything you can't undo, for robot teams, for sim-to-real, and for IFM's own red-teaming. Next up: a real SO-100 arm, and closed-loop replanning.",
      action: "None. Keep the pace up.",
      transition: "(No transition line. Go straight to the close.)",
    },
    {
      n: 10, name: "Close", dur: 5,
      screen: "Measure twice. Act once. Repo and live demo URLs, plus the stack.",
      say: "Measure twice. Act once. It's open source. Try the live demo.",
      action: "Stop talking. Leave this slide up for Q&A.",
      transition: "(End.)",
    },
  ];
}

export function notesFor(s) {
  return `${s.say}\n\n[ON STAGE] ${s.action}\n[TRANSITION] ${s.transition}\n[TIME] ${s.dur}s`;
}
