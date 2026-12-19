# TL6.2 (#2753): the swarm round the pointer, OBSTACLE 0 / 50 / 100

`node docs/captures-2753-obstacle-dial/capture.mjs` (from `app/`). 900x630, drawn by the app's own GL renderer (software GL).

The marks are the real resolver's: motion law v1, seed 2753, 150 particles, the pointer held at the centre. The small white cross is the pointer, added afterwards. Each still is 45 frames through ACCUM, so a mark's path shows.

| file                  | OBSTACLE        | marks within 50 units of the pointer (mean, frames 300-1800) |
| --------------------- | --------------- | ------------------------------------------------------------ |
| `murmuration-0.png`   | 0, today's pull | 13.62                                                        |
| `murmuration-50.png`  | 0.5             | 5.17                                                         |
| `murmuration-100.png` | 1               | 0.01                                                         |
| `flock-0.png`         | 0, today's pull | 106.36                                                       |
| `flock-50.png`        | 0.5             | 58.35                                                        |
| `flock-100.png`       | 1               | 3.75                                                         |

- **Murmuration** (fast) wraps round an empty pocket at 1.
- **Flock** (hype, slow) splits and thins at 1, with no clean ring.
- **At 0.5** both still gather on the pointer, more loosely: half the pull is still a pull.
- **The moment is chosen**, the same way for every dial: the 45 frames with the most marks within 180 units of the pointer. At 1 the swarm is often elsewhere, so a fixed frame can show an empty pointer and no parting. The table is over the whole run.
- Not a browser session: the resolver is driven directly, not through `liveLoop` and a real cursor.
