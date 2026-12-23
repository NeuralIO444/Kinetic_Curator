# TASTE scripts read the app's one EXPORT file

**Loop**
- Broken: the app writes one file, ↓ EXPORT (#1216), but the retrain scripts still wanted two older ones. `hits_bridge.py build`
  crashed on it (`string indices must be integers`), and `pool_recipes.mjs` took the bundle for a project and wrote 200 recipes
  without the project's marks, palette or layers, with no error.
- Broken: `curator.py selfcheck` failed on every machine that has scikit-learn, so `mlx_setup.sh` ended in SETUP FAILED. The
  test still expected "recency" memory; the ruled default is all-time ("canon", D5, 2026-11-01), which the code already does.
- Fix: both scripts unwrap the EXPORT file; older files work as before; a file without a project or favorites says what to do.
- Docs: the runbook, quickstart and plan name the buttons that exist (↓ EXPORT, ↑ IMPORT) and where "curated pick · mlx" shows.

**Checked**: a real export from the running app with three favorites, through recipes, three renders and labels: the same
recipes and labels as when the file was split by hand. `curator.py selfcheck` passes with numpy and scikit-learn installed.
**Not checked**: `embed` needs MLX, so it runs only on the Mac Studio.
