# Browser performance

The reference run met both proposed p95 targets at one and twenty people. Updating a pre-fitted 75-point head took at most **0.025 ms at p95** against a 2 ms budget. The mounted editor took at most **1.815 ms at p95** to process a preview and submit its canvas drawing against a 16.7 ms budget.

## Measured times

All values are milliseconds. Each cell gives the median and p95 for one operation.

| Operation | One person | Twenty people | Warmup | Measured |
|---|---:|---:|---:|---:|
| Fit one selected head | 4.930 / 7.315 | 5.425 / 6.575 | 10 | 50 |
| Project that fitted head | 0.015 / 0.020 | 0.015 / 0.025 | 500 | 3,000 |
| Preview in a session without a view | 0.035 / 0.045 | 0.035 / 0.065 | 100 | 1,000 |
| Preview in a mounted editor with drawing | 0.460 / 0.650 | 1.375 / 1.815 | 40 | 240 |
| Animation frame interval | 16.665 / 16.670 | 16.665 / 16.670 | 40 | 240 |

Neither scene recorded an animation frame interval above 25 ms. Creating a complete session from an already decoded document took 13.22 ms and 146.54 ms, respectively, in a single measurement after one warmup. This includes fitting every head and both hands per person. Hosts opening a group scene should create the session once and reuse it during interaction.

## Reference system

- AMD Ryzen 9 9950X3D, 16 cores, 32 logical processors, 62 GiB of memory reported by the OS
- Windows x64 10.0.26300, Node 24.18.0, Playwright Chromium headless 151.0.7922.34
- 1440 × 900 viewport, 1074 × 806 canvas, device pixel ratio 1
- 900 × 1000 pose for the single subject and 4500 × 4000 for a five-column, four-row arrangement of the same original sample

## Reproduce

From the source checkout, install the locked dependencies and Chromium once, then run the benchmark.

```sh
npm ci
npx playwright install chromium
npm run bench
```

The benchmark serves the source modules on a temporary loopback port and uses an isolated browser page for higher-resolution timers. It edits the last person with a repeating combination of sinusoidal yaw, pitch and roll. Every measured projection must return exactly 75 landmarks. Each preview runs inside a single transaction that is canceled after measurement. The editor fits the entire scene in the viewport and redraws all people, the grid, selected face lines, controls and ring.

The script reports nearest-rank percentiles and maxima from individual calls, without removing slow samples. Mounted previews run once per animation frame. The timing includes synchronous session updates, DOM control synchronization and Canvas 2D command submission. The animation interval measures the browser's callback cadence separately. Neither measure establishes physical input-to-display latency. Scene complexity, hardware, concurrent work, device pixel ratio and the graphics backend affect the result. The script exits with a failure if either p95 budget is missed on the test machine.
