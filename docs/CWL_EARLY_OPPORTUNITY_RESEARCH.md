# Early CWL opportunity research (5 Dec 2026)

Reference: Galaxy, RH19, 17 recent CW attacks, reported mean 2.12 stars, no planned appearances on days 1–3, four on days 4–7, AUTO. Day 3 reportedly contains six RH18 opponents. This is a reported reference scenario, not an archived replay or verified current roster. Related #381, #400, #402, #44.

## Current behavior
The deployed rest planner chooses the closest opponent RH for the daily lineup cost. It does not allocate actual target capacity in that calculation. The separate target planner must not be confused with the roster cost. A player with a late first appearance cannot supply early live CWL evidence. The first-appearance guarantee does not guarantee its timing. Missing CWL data is not a recorded failure; current normal-CW form and reliability remain relevant.

## Isolated experiment
Run the unmodified rest planner with the actual global solver. For each eligible player whose baseline first appearance is after day 3, independently compare a bounded discount of 24/48/96 original objective units for exactly one verified, unlocked preparation day no later than day 3. Require no started appearance, no retained CWL sample (including previous RH), no uncertain earlier round, no explicit FIX/exact/less preference or non-AUTO status on the candidate day, at least one opponent at equal or lower RH. Never claim these opponents are assigned or free. Do not combine candidate discounts, never guarantee an early appearance, never override hard rules. Normal CW history, reliability, rotation, medal and stability costs remain in the solver. Report first day, total appearances, changed lineups, original day-cost component delta, confirmed opponent RH distribution. Not a complete objective delta or calibrated expected stars.

## Before live integration
- Verify synthetic cases, 15/30 and 5/7, all modes, existing constraints, phase transitions, first actual hit, missed and pending distinctions.
- Compare on real read-only scoped inputs, including Galaxy if evidence is still available. Do not reconstruct overwritten decisions from current facts.
- Evaluate actual candidate/target feasibility and competition for lower RH targets; current RH19 vs RH18 evidence, opponent defensive strength where verified. No automatic assumption of triple.
- Compare full objective (including count and stability), opportunity tradeoffs across several players, and re-evaluate after a verified live hit. Define mode-specific policy only after calibration; test no repeated bonuses and no starvation. Never change started wars.
- No new production imports, DB migration, publish, or weight change. Current experimental numbers are research constants, not selected production values.
