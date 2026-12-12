# sundial-labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/newgodev/sundial-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/newgodev/sundial-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Sundial Labyrinth — Sunken Vaults of the Brass Cartographer** is an original, zero-dependency, 100% offline 2.5D architectural maze game built with handcrafted HTML5 Canvas, real-time 2D raycasted lantern lighting, and procedural Web Audio.

### Highlights
- **Architectural 2.5D Labyrinth**: Extruded stone walls with bevel rims, brass sconces, sandstone flagstones, golden Ariadne breadcrumb thread, and dead-end cold draft wisps.
- **4 Escalating Seeded Vaults**: Progress from *Sundial Atrium* (`19×13`) through *Sluice Cistern* (`21×15`), *Clockwork Foundry* (`23×17`), and *Grand Orrery* (`25×17`) with guaranteed state-space BFS solvability and exact Optimal Par steps.
- **Route-Changing Tools & Stakes**: Use **Sonar Pulse** (`Space` / `1`), **Breach Charge** (`E` / `2`) to shatter cracked masonry shortcuts, and **Astral Waystone** (`F` / `3`) to anchor and recall from risky branches while managing your draining **Lantern Flame**, **Bronze Pressure Plates / Sluice Gates**, **Brazier Shrines**, and patrolling **Cinder Wards**.
- **Live Cartographer Map & Escape Ledger**: Click-to-path live fog-of-war minimap (`M` for full Atlas) and post-vault Route Replay Ledger comparing your traveled gold path against the optimal cyan shortest route.

## Run it

```sh
node serve.ts
# Then open http://localhost:8080 in desktop Chrome
# Package the make.fun dossier locally:
MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=pskwv792&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
