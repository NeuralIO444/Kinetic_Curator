// curator/cultureForecastFeatures.mjs — #2571: the CULTURE dish-forecast feature universe.
//
// The K-deal heads judge an assembled record (kDealFeatures.mjs); this head judges a DISH STATE —
// what the one dish looks like at one beat, read from the telemetry/exports the dish ALREADY
// produces. This module owns the universe: the names, the version, the extractor that turns a
// dish snapshot into the walker's vector, and the labeled-row shape the offline trainer
// (studio/train_culture_forecast_head.py) consumes.
//
// READ-ONLY BY CONSTRUCTION (the issue's hard boundary): this module imports NOTHING from the
// CULTURE lane — no engine/culture*, no dish mechanics. It consumes a plain snapshot object
// assembled by the caller from existing read surfaces:
//   - curator/dishDensityLive.js  getDishDensityField()  → the contact-density field
//     ({ cellSize, originX, originY, cols, rows, counts, total, max, tick })
//   - engine/cultureWorld.mjs     cultureLifeField(world) → the soil's published face
//     ({ cols, rows, gen, level, activity }) — level 1 where the ground lives, 0 dead
//   - engine/cultureWorld.mjs     cultureCitizenAt(world, i) / cultureCitizenLife(world, i)
//     → per-citizen layout + life readings ({ fat, starving, decay, cause, ... })
//   - engine/cultureWorld.mjs     cultureMorsels(world)  → the food standing in the dish
//   - engine/cultureWorld.mjs     cultureSoilAt(world, x, y) → { living, level, ... } per point,
//     which is how a citizen's ground (live/dead) is read without touching the sim
//   - curator/dishPressure.js     getDishPressure() / getDishReading() → the pin pressure 0..1
//   - curator/dishPins.js         sanitizePins(...) → the pin count the pressure reads
//   - the world's room (world.gait.room, fed by curator/cultureRoomLive.js) → { energy, ... }
// The snapshot is data the dish already published; assembling it changes nothing in the dish.
//
// Encoding law (the walker's conventions, shared with the recipe / decision / K-deal universes):
//   - categoricals live at the top level; an absent one fails every '=' split test,
//   - numerics live in the `num` block under their full name; an absent one walks as 0.
// Any readable subset of a snapshot yields a valid vector, and absence is one consistent fact
// on both sides of the train/walk boundary.
//
// Bump CULTURE_FORECAST_FEATURES_VERSION whenever a name, a meaning or an encoding rule
// changes: heads declare the features they split on, validation binds those names to this
// universe, and a stale head's names falling out of the universe neutralizes the artifact
// rather than walking a lie.

/** The dish-forecast feature-universe version. The trainer stamps it into every entry. */
export const CULTURE_FORECAST_FEATURES_VERSION = 1;

/** The forecast horizon, in beats: one restage cycle (the draft's ruled default — forecasts
 * decay fast and the actors' loop is short). Rows are labeled at exactly this horizon. */
export const FORECAST_HORIZON_BEATS = 8;

/** The three forecast outputs, in artifact order — one vocabulary end to end (the section
 * keys, the trainer's targets, the scorer keys). */
export const CULTURE_FORECAST_OUTPUTS = Object.freeze(['dieOff', 'deadGround', 'dishCost']);

/** Categorical dish features (top level of the vector): the room the dish is playing in,
 * as fed by the cultureRoomLive bridge (low | mid | high; absent while no reading stands). */
export const DISH_CATEGORICALS = Object.freeze(['roomEnergy']);

/** Numeric dish features (the vector's `num` block, by bare key): the population by kind and
 * age band, the food/energy fields, the ground (dead share and its recent delta), where the
 * citizens stand relative to live/dead ground, the crowding the pins feel, and the take age. */
export const DISH_NUMERICS = Object.freeze([
  'citizens',
  'beasts',
  'young',
  'old',
  'meanAge',
  'meanFat',
  'starvingShare',
  'food',
  'foodPerCitizen',
  'densityTotal',
  'densityMax',
  'densityMean',
  'deadShare',
  'deadDelta',
  'liveShare',
  'meanActivity',
  'onDeadShare',
  'pressure',
  'pins',
  'takeAge',
]);

/** The feature names a dish-forecast head may declare, in binding order: the categoricals,
 * then `num.<key>` for each numeric. The trainer binds its columns to exactly this universe;
 * anything outside it is a head the app cannot score honestly. */
export function dishForecastFeatureNames() {
  return [...DISH_CATEGORICALS, ...DISH_NUMERICS.map((k) => `num.${k}`)];
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const list = (x) => (Array.isArray(x) ? x : []);

/** A level array's readings (the life field's arrays may be typed arrays — read by index). */
function levelStats(level) {
  const arr = level && typeof level.length === 'number' ? level : [];
  let n = 0,
    live = 0,
    sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!finite(v)) continue;
    n++;
    sum += v;
    if (v >= 0.5) live++;
  }
  return n ? { cells: n, liveShare: live / n, deadShare: 1 - live / n, meanLevel: sum / n } : null;
}

function meanOf(arr) {
  const xs = list(arr).filter(finite);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/**
 * One dish snapshot → its feature vector, in the walker's shape ({ ...categoricals,
 * num: {...} }). The snapshot is the plain object assembled from the read surfaces named in
 * the header:
 *   { densityField, lifeField, citizens: [{ kind, age, fat, starving, onDead }],
 *     morselCount, pressure, pinCount, roomEnergy, takeAgeBeats, prevDeadShare }
 * Every field is optional; what is absent stays absent (the encoding law). `citizens[].kind`
 * is the citizen's own kind string ('beast' counts into num.beasts; everything else is a
 * citizen); `age` is in beats, banded at AGE_YOUNG_BEATS / AGE_OLD_BEATS below.
 */
export const AGE_YOUNG_BEATS = 120;
export const AGE_OLD_BEATS = 1200;

export function dishForecastFeatures(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const out = { num: {} };
  if (typeof s.roomEnergy === 'string' && s.roomEnergy) out.roomEnergy = s.roomEnergy;

  const citizens = list(s.citizens).filter((c) => c && typeof c === 'object');
  const beasts = citizens.filter((c) => c.kind === 'beast');
  const folk = citizens.filter((c) => c.kind !== 'beast');
  out.num.citizens = folk.length;
  out.num.beasts = beasts.length;
  const ages = citizens.map((c) => c.age).filter(finite);
  if (ages.length) {
    out.num.meanAge = ages.reduce((a, b) => a + b, 0) / ages.length;
    out.num.young = ages.filter((a) => a < AGE_YOUNG_BEATS).length;
    out.num.old = ages.filter((a) => a >= AGE_OLD_BEATS).length;
  }
  const fats = citizens.map((c) => c.fat).filter(finite);
  if (fats.length) out.num.meanFat = fats.reduce((a, b) => a + b, 0) / fats.length;
  if (citizens.length) {
    out.num.starvingShare = citizens.filter((c) => c.starving).length / citizens.length;
    out.num.onDeadShare = citizens.filter((c) => c.onDead === true).length / citizens.length;
  }
  if (finite(s.morselCount)) {
    out.num.food = s.morselCount;
    if (citizens.length) out.num.foodPerCitizen = s.morselCount / citizens.length;
  }

  const df = s.densityField && typeof s.densityField === 'object' ? s.densityField : null;
  if (df) {
    if (finite(df.total)) out.num.densityTotal = df.total;
    if (finite(df.max)) out.num.densityMax = df.max;
    const cells = finite(df.cols) && finite(df.rows) ? df.cols * df.rows : 0;
    if (cells > 0 && finite(df.total)) out.num.densityMean = df.total / cells;
  }

  const lf = s.lifeField && typeof s.lifeField === 'object' ? s.lifeField : null;
  if (lf) {
    const stats = levelStats(lf.level);
    if (stats) {
      out.num.deadShare = stats.deadShare;
      out.num.liveShare = stats.liveShare;
      if (finite(s.prevDeadShare)) out.num.deadDelta = stats.deadShare - s.prevDeadShare;
    }
    const act = meanOf(lf.activity && typeof lf.activity.length === 'number' ? Array.from(lf.activity) : lf.activity);
    if (act !== null) out.num.meanActivity = act;
  }

  if (finite(s.pressure)) out.num.pressure = s.pressure;
  if (finite(s.pinCount)) out.num.pins = s.pinCount;
  if (finite(s.takeAgeBeats)) out.num.takeAge = s.takeAgeBeats;
  return out;
}

// ─── the labeled-row collection path ────────────────────────────────────────
//
// A row pairs one snapshot's features with the outcomes realized FORECAST_HORIZON_BEATS
// later, read from the SAME published surfaces at the later beat (deaths counted off the
// citizens' life readings, the realized dead share off the later life field, the realized
// dish frame cost off the take's own frame timing). Rows are the trainer's only food: the
// live-true set only — a row is live-true when both beats were read off a live take's
// published telemetry, never synthesized, never replayed from a bake.

/** The labeled-row file kind (the trainer refuses anything else). */
export const FORECAST_ROW_KIND = 'kc-culture-forecast-rows';
export const FORECAST_ROW_VERSION = 1;

/**
 * Build one labeled row from a snapshot and its realized outcomes
 * ({ deaths, population, deadShare, dishCostMs } at snapshot + FORECAST_HORIZON_BEATS).
 * Returns the row, or null when the pair cannot honestly label (no citizens at the snapshot
 * beat — a die-off share over nobody is not a measurement).
 */
export function buildForecastRow(snapshot, outcome, { takeId = '', liveTrue = true } = {}) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const o = outcome && typeof outcome === 'object' ? outcome : {};
  const pop = list(s.citizens).length;
  if (!pop || !finite(o.deaths) || !finite(o.deadShare)) return null;
  const row = {
    takeId: String(takeId || ''),
    horizonBeats: FORECAST_HORIZON_BEATS,
    liveTrue: liveTrue === true,
    features: dishForecastFeatures(s),
    labels: {
      dieOff: Math.max(0, Math.min(1, o.deaths / pop)),
      deadGround: Math.max(0, Math.min(1, o.deadShare)),
      dishCost: finite(o.dishCostMs) && o.dishCostMs >= 0 ? o.dishCostMs : null,
    },
  };
  return validateForecastRow(row) ? row : null;
}

/** Is this a trainable row? The trainer's gate, restated for the app side: live-true, the
 * ruled horizon, a feature vector inside the universe, and finite labels (dishCost may be
 * null — that row then trains only the two share outputs). */
export function validateForecastRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  if (row.liveTrue !== true) return false;
  if (row.horizonBeats !== FORECAST_HORIZON_BEATS) return false;
  const names = new Set(dishForecastFeatureNames());
  const f = row.features;
  if (!f || typeof f !== 'object' || !f.num || typeof f.num !== 'object') return false;
  for (const k of Object.keys(f)) {
    if (k === 'num') continue;
    if (!names.has(k)) return false;
  }
  for (const k of Object.keys(f.num)) if (!names.has(`num.${k}`) || !finite(f.num[k])) return false;
  const l = row.labels;
  if (!l || typeof l !== 'object') return false;
  if (!finite(l.dieOff) || l.dieOff < 0 || l.dieOff > 1) return false;
  if (!finite(l.deadGround) || l.deadGround < 0 || l.deadGround > 1) return false;
  if (l.dishCost !== null && (!finite(l.dishCost) || l.dishCost < 0)) return false;
  return true;
}

/** The trainable dataset document the studio script consumes: only valid rows land. */
export function buildForecastDataset(rows) {
  const clean = list(rows).filter(validateForecastRow);
  return {
    kind: FORECAST_ROW_KIND,
    version: FORECAST_ROW_VERSION,
    featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
    horizonBeats: FORECAST_HORIZON_BEATS,
    rows: clean,
  };
}
