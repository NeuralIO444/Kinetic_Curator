# MLX Curator runbook — Phase 1 (Mac Studio)

**What this is, in plain language:** the Curator learns *your* taste. You show
it renders you kept vs ones you passed on, and it learns to spot more keepers
— then ranks a fresh batch so the good stuff floats to the top. Phase 1 is just
proving that loop works. The embedding step (turning each PNG into a list of
numbers the taste model can read) now runs on **Apple MLX** with a SigLIP
vision model, instead of PyTorch. Same commands, same files, faster on your
Mac Studio.

**Success criterion:** you look at the diversified top 20 and say it found
keepers. That's the whole test. (The `train` step also prints a ROC-AUC number —
above 0.6 means better than chance — but your eyes are the verdict.)

Everything below runs on the Mac Studio. Nothing here touches the web app.

---

## 0. One-time setup

```bash
cd Kinetic_Curator/studio
# studio/ is a script collection, not a package — install the deps directly
# (setuptools flat-layout discovery refuses `pip install -e .` here).
python3 -m pip install "mlx-embeddings>=0.1" "pillow>=11" "numpy>=2" "scikit-learn>=1.5"
```

First `embed` run downloads the SigLIP weights from Hugging Face (~2 GB,
one time, lives in `~/.cache/huggingface`).

Sanity check (no model needed, runs anywhere):

```bash
python3 studio/curator.py selfcheck   # -> "curator selfcheck OK"
```

Smoke test the MLX path on 3 images before the big run:

```bash
mkdir -p /tmp/curator-smoke && cp pool/seed-0001.png pool/seed-0002.png pool/seed-0003.png /tmp/curator-smoke/
python3 studio/curator.py embed /tmp/curator-smoke/
# -> /tmp/curator-smoke/curator-index.npz  (3 x 1152)
```

## 1. Benchmark — MLX vs the old torch path (images/sec)

Time the new backend on 200 images (timings exclude the one-time model load):

```bash
python3 - <<'EOF'
import time, glob
from pathlib import Path
from curator import embed_images
paths = sorted(Path("pool").rglob("*.png"))[:200]
t = time.time(); embed_images(paths, "mlx-community/siglip-so400m-patch14-384", log=lambda *_: None)
print(f"MLX SigLIP: {200/(time.time()-t):.1f} images/sec")
EOF
```

The old torch/open_clip backend is no longer in the repo, so to compare, run
this in a throwaway venv (it does not touch your install):

```bash
python3 -m venv /tmp/torchbench && /tmp/torchbench/bin/pip install -q torch open_clip_torch pillow numpy
/tmp/torchbench/bin/python - <<'EOF'
import time, torch, open_clip
from pathlib import Path
from PIL import Image
model, _, preprocess = open_clip.create_model_and_transforms("ViT-L-14-quickgelu", pretrained="openai")
device = "mps" if torch.backends.mps.is_available() else "cpu"
model = model.to(device).eval()
paths = sorted(Path("pool").rglob("*.png"))[:200]
t = time.time()
with torch.no_grad():
    for i in range(0, 200, 32):
        px = torch.stack([preprocess(Image.open(p).convert("RGB")) for p in paths[i:i+32]])
        model.encode_image(px.to(device))
print(f"torch/open_clip ({device}): {200/(time.time()-t):.1f} images/sec")
EOF
```

Expect MLX to win on Apple Silicon (unified memory, no MPS copy overhead).
Either way, write both numbers down — they're the baseline for future phases.

## 2. The full Phase 1 loop

`base.project.json` below is the project inside the app's PIPELINE → ↓ EXPORT file (`parts.project`). `studio/mlx_run.py --phase 1
--hits export.json` takes it out for you.

**a) Render a pool** (200 is a good first size; more is better for training):

```bash
python3 studio/studio.py batch base.project.json -o pool/ --count 200
```

> **The pass pool must be VARIED (learned the hard way, 2026-10-08, #762).** `studio.py batch` re-renders ONE project with a
> new seed each time, so every pass shares its mode, palette and behaviour. That has two effects: the probe separates the
> keeps from the passes trivially (ROC-AUC 1.000 is an artifact, not skill), and the distilled head, which is fitted on this
> pool, has nothing to learn from (head fidelity 0.172, below the 0.3 bar). Use the synthetic rig instead; it rolls the
> WHOLE scene with the instrument's own chaos roll (mode, palette, behaviour, symmetry, fx), headless and seeded:
>
> ```bash
> # six parallel shards of 80 = 480 varied passes; about 15 minutes. Different --seed per shard, one --prefix each.
> for k in 1 2 3 4 5 6; do node studio/pool_rig.mjs --count 80 --seed $((100+k)) --prefix s$k --out pool/ & done; wait
> # features.json for the head: merge the shards' s*-features.json (they are already at the app's current feature version)
> ```
>
> Likes are the keeps' **original exported PNGs** (one per distinct keep; repeated exports of one scene count once). The pass
> renders then come from the rig and the likes from your own exports, so label them yourself (`keep-<hex>.png` = 1, the rest = 0).
> First result with this process: 23 keeps / 480 passes gave head fidelity 0.733 (held-out 0.595) and probe ROC-AUC 0.830.
> Rule of thumb: aim for 30+ keeps across at least 5 different systems, and 400+ varied passes.

**b) Embed it** (this is the new MLX step):

```bash
python3 studio/curator.py embed pool/
# -> pool/curator-index.npz  (200 x 1152)
```

**c) Label likes vs passes** — pick whichever feels faster:

```bash
# Flip through one by one in Preview (y = like, n = pass):
python3 studio/curator.py label --index pool/curator-index.npz --out labels.json

# ...or contact sheets, then list the winners by number:
python3 studio/curator.py sheet --index pool/curator-index.npz --out sheets/
python3 studio/curator.py apply-sheet --index pool/curator-index.npz \
    --out labels.json --likes 3,7,12,41 --passes 5,9,22
```

Aim for **at least 20 likes and 20 passes** — the probe needs both sides.
Shortcut: your HITS exports convert directly —
`python3 studio/hits_bridge.py build --help` turns your favourites into
`labels.json`, one like per different scene (favourites that share a seed stay apart).

**No-export path (#1173):** every keep (F, J, ★) and every pass (X) in the
app appends one line to `keeps.jsonl` / `passes.jsonl`. Save them with
Pipeline → ↓ LEDGERS into a folder (the desktop app also keeps them in
`$APPDATA/ledgers/`), then:

```bash
python3 studio/mlx_run.py --phase 1 --ledgers path/to/ledgers
```

Keeps are positives, passes negatives; other pool renders stay passes. A bad
line is skipped with a warning. Labels only — nothing steers the canvas live.

**d) Train the taste model:**

```bash
python3 studio/curator.py train --index pool/curator-index.npz \
    --labels labels.json --out taste.npz
```

Watch the ROC-AUC line: **> 0.6 = better than chance**, higher = more signal.
If it's ~0.5, you need more labels (or more varied ones).

**e) Rank a fresh batch and look at the top 20:**

```bash
python3 studio/studio.py batch base.project.json -o pool2/ --count 200 --start-seed 10000
python3 studio/curator.py embed pool2/
python3 studio/curator.py rank --index pool2/curator-index.npz \
    --model taste.npz -k 20 --open
```

`--open` pops the 20 in Preview. The list is diversified — similar-looking
renders get spread out so you see 20 *different* candidates, not 20 siblings.

**The verdict is yours:** did it find keepers? If yes, Phase 1 is done and the
taste model graduates to real work (Smart Evolve, semantic search). If no —
more labels, or tell me and we dig into why.

## 3. Notes

- **Old indexes don't carry over.** If you embedded with the old torch/CLIP
  backend, re-run `embed` — the `.npz` format is identical, but the numbers
  inside come from a different model (1152 dims now, was 768). The `train`
  step refuses to mix them, loudly, rather than silently giving wrong answers.
- **`selfcheck` is still stdlib-only** for the selection logic. All MLX imports live behind the
  model-loading boundary; the Taste v1 train/head check (#762) runs too when numpy +
  scikit-learn are installed (they are, via `.[curator]`) and prints a skip line otherwise.
- **The app never sees MLX.** Phase 2 below hands it a small distilled head in `taste.json`
  (recipe features, no embeddings) — the browser scores with that, never with images.
- First `embed` on a fresh machine is slow (weight download); subsequent runs
  are fast. If `embed` fails to load the model, the error message tells you
  exactly what to install.

## 4. Phase 2 — `taste.json` → the app (#762)

**What this adds, in plain language:** Phase 1's probe ranks *images*. The live
CURATOR button can't use it — it scores 8 freshly rolled recipes per press and
never renders them. So `train` also **distils** the probe into a small head over
each render's named recipe features (the ones every sidecar carries since #759).
That head is what the app runs, and `inspect` reads it back in words.

First, in the app: press **F** on the ones you like (the HITS strip at the bottom counts them; only favorites teach this
model, a plain keep with J does not). HITS live in that browser, so rate in the one that already has yours. Then
**PIPELINE → ↓ EXPORT** saves one file, `kinetic-curator-bundle-….json`. It carries both the project the pool starts from
and your favorites. You never rate the pool: its renders count as the passes.

One copy-paste block, from the repo root on the Mac Studio. Use a fresh `pool/` folder per retrain:

```bash
cp "$(ls -t ~/Downloads/kinetic-curator-bundle-*.json | head -1)" export.json

# 1. a VARIED pool, rolled with the same dice CURATE uses (~200 is plenty)
node studio/pool_recipes.mjs export.json --count 200 --seed 1 --out pool-recipes/
#    since #2707 each recipe also deals its own effects (0-3), patterns and math tracks; --layout-only for the old pool
python3 studio/hits_bridge.py pool --recipes pool-recipes/ --pool pool/      # resumable

# 2. your favorites are the likes
python3 studio/hits_bridge.py build --hits export.json --pool pool/ --out labels.json
#    -> labels.json + features.json (renders each favorite missing from the pool as hit-<seed>-<recipe>.png)
#    its first line counts your favorites; the likes at the end should match the "different scenes" there

# 3. embed + train (writes taste.json: probe + distilled head + manifest)
python3 studio/curator.py embed pool/
python3 studio/curator.py train --index pool/curator-index.npz --labels labels.json \
    --features features.json --out taste.json

# 4. read it in words — does this sound like you?
python3 studio/curator.py inspect taste.json

# 5. app: PIPELINE → ↑ IMPORT → taste.json  (it says "Taste loaded")
#    the tooltip on CURATOR in the top bar then reads "curated pick · mlx"
```

**What good looks like:** `train` prints ROC-AUC above 0.6 and a head fidelity
above 0.3; `inspect` reads like you ("leans sparse, large marks, trails on; avoids
screen blend"). Fidelity under 0.3 means recipe features can't reproduce what the
probe learned — the app then keeps the persona curator and says so. More keeps,
and a pool that varies what you actually vary, are the fixes.

**Privacy:** `taste.json` stores content hashes of the training renders, never the
images. It moves machines with the file; the app keeps it per machine
(`kc:taste:v1`), never in project files.


## 5. Lois boldness probe (#954)

Taste stays keep-vs-pass. A second probe, on the same frozen embeddings,
learns favorites vs kept-but-not-favorited — what turns a keeper into
something exceptional. Passes are not rows in this probe.

```bash
# bold.json is keeps only: 1 = favorited seed, 0 = kept, not favorited
python3 studio/hits_bridge.py bold --labels labels.json --hits export.json --pool pool/ --out bold.json
python3 studio/curator.py train --index pool/curator-index.npz --labels labels.json \
    --features features.json --bold bold.json --out taste.json
python3 studio/curator.py inspect taste.json
```

`inspect` prints a second line for Lois. The app keeps the head (probe
weights stay out of the browser) and scores boldness beside taste. It does
not pick with it. CRIT stays parked until that head's fidelity clears 0.3.
Neither probe trains until the keep/pass labels exist (#762).
