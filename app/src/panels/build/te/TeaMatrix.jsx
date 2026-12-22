// TE button matrix — the ONE discrete-choice component (#1202).
//
// Everything discrete renders ink/red (KC-1 DS #1121 r5): quiet ink outline
// at rest, hard inverted (ink fill) when selected, or the one red when
// tone="red". Amber never marks a discrete state (r6).
import { useRef } from 'react';
import { isDoublePress } from './doublePress.mjs';

// `onDouble` (#2927) is optional: with it, a second quick press on the same cell calls it instead of `onChange`.
export function TeaMatrix({
  options,
  value,
  pendingId = null,
  onChange,
  onDouble = null,
  tone = 'ink',
  ariaLabel,
  columns,
}) {
  const last = useRef(null);
  const press = (id, at) => {
    const double = !!onDouble && isDoublePress(last.current, { id, at });
    last.current = double ? null : { id, at };
    (double ? onDouble : onChange)(id);
  };
  return (
    <div
      className="te-matrix"
      role="group"
      aria-label={ariaLabel}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((opt) => {
        const id = typeof opt === 'string' ? opt : opt.id;
        const label = typeof opt === 'string' ? opt : (opt.label ?? opt.id);
        const selected = id === value;
        // #2493 slice 2 — the pending mark: the tile an in-flight dissolve
        // is heading to, distinct from (and never instead of) the pressed
        // tile, which keeps naming the committed value. aria-pressed is
        // untouched: pending is not pressed.
        const pending = !selected && pendingId != null && id === pendingId;
        return (
          <button
            key={id}
            type="button"
            className={`te-cell${selected ? ' sel' : ''}${pending ? ' pending' : ''}${tone === 'red' && selected ? ' sel-red' : ''}`}
            aria-pressed={selected}
            data-pending={pending ? 'true' : undefined}
            title={typeof opt === 'string' ? undefined : opt.title}
            onClick={(e) => press(id, e.timeStamp)}
            // a held Enter repeats the click many times a second; one press is one deal
            onKeyDown={onDouble ? (e) => e.repeat && e.key === 'Enter' && e.preventDefault() : undefined}
          >
            {typeof opt !== 'string' && opt.glyph && (
              <span className="te-glyph" aria-hidden="true">
                {opt.glyph}
              </span>
            )}
            <span className="te-cell-label">{label}</span>
            {typeof opt !== 'string' && opt.pips !== undefined && (
              <span className="te-pips" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <i key={n} className={opt.pips >= n ? 'lit' : ''} />
                ))}
              </span>
            )}
            {/* #1607 — the off-detent mark (DS §2.1): on a mode row, the lit
                cell wears a dot when the stored value is not exactly the
                stop it lights. */}
            {typeof opt !== 'string' && opt.dot && <span className="te-dot" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
