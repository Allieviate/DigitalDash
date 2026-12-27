/*
 * Choosing what the middle of the cluster shows.
 *
 * The grid drawn here uses the cluster's own row split, so the
 * arrangement on this screen is the arrangement on the dash - four
 * readouts appear as two and two in both places. A picker that laid
 * its slots out differently from the thing it configures would make
 * the user guess which slot they were editing, and the slot numbers
 * would mean one thing here and another there.
 *
 * Picking a channel that is already in another slot swaps the two
 * rather than duplicating it. Two slots showing coolant temperature
 * is never what someone meant, and refusing the tap with no
 * explanation is worse than doing the obvious thing.
 */

import React, { useState } from 'react';

import EditableSlider from './EditableSlider';
import {
  READOUT_CATALOGUE, READOUT_BY_ID, READOUT_MIN, READOUT_MAX,
  readoutSlots, readoutCount, gridRows,
} from '../../cluster/readouts';

const CARD = {
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 10,
  padding: 24,
};

const slotStyle = (selected) => ({
  flex: '1 1 0',
  minWidth: 0,
  padding: '10px 6px',
  borderRadius: 8,
  cursor: 'pointer',
  background: selected ? 'rgba(54,208,122,0.14)' : '#101013',
  border: selected ? '2px solid #36d07a' : '2px solid rgba(255,255,255,0.10)',
  color: '#fff',
  fontFamily: 'Orbitron, sans-serif',
  outline: 'none',
});

/* Swap if the channel is already placed, otherwise just drop it in.
 * Pure, and exported, because the swap is the part with a rule worth
 * pinning and it should not need a rendered component to check. */
export function assignSlot(slots, index, id) {
  const next = [...slots];
  const existing = next.indexOf(id);
  if (existing === index) return next;
  if (existing >= 0) next[existing] = next[index];
  next[index] = id;
  return next;
}

const ReadoutPicker = ({ count, slots, onCount, onSlots }) => {
  const [selected, setSelected] = useState(0);

  const n = readoutCount(count);
  const chosen = readoutSlots(slots, n);
  const rows = gridRows(n);
  /* Clamped rather than left pointing past the end: lowering the
   * count while a later slot is selected would otherwise leave the
   * channel list editing a slot that is no longer drawn. */
  const active = Math.min(selected, n - 1);

  const setCount = (val) => {
    const next = readoutCount(val);
    onCount(next);
    /* The slots are grown or trimmed here rather than left to the
     * cluster to work out, so what this screen shows and what is
     * stored are the same list. */
    onSlots(readoutSlots(chosen, next));
    if (active >= next) setSelected(next - 1);
  };

  let slotNo = 0;
  return (
    <div style={CARD}>
      <h3 style={{
        fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff',
        marginBottom: 20, letterSpacing: '0.1em',
      }}>
        READOUTS
      </h3>

      <EditableSlider
        label="How many"
        value={n}
        min={READOUT_MIN}
        max={READOUT_MAX}
        step={1}
        onChange={setCount}
      />

      <div style={{ color: '#8e8e9c', fontSize: 12, margin: '18px 0 8px' }}>
        Tap a slot, then pick what goes in it.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((cols, r) => (
          <div key={r} style={{ display: 'flex', gap: 8 }}>
            {Array.from({ length: cols }, () => {
              const i = slotNo;
              slotNo += 1;
              const entry = READOUT_BY_ID[chosen[i]];
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-pressed={i === active}
                  data-testid={`readout-slot-${i}`}
                  style={slotStyle(i === active)}
                >
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    {entry ? entry.badge : '--'}
                  </div>
                  <div style={{
                    fontSize: 10, color: '#8e8e9c', marginTop: 4,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {entry ? entry.name : 'Empty'}
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div style={{ color: '#8e8e9c', fontSize: 12, margin: '18px 0 8px' }}>
        Slot {active + 1} shows
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {READOUT_CATALOGUE.map((r) => {
          const here = chosen[active] === r.id;
          const elsewhere = !here && chosen.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSlots(assignSlot(chosen, active, r.id))}
              aria-pressed={here}
              data-testid={`readout-channel-${r.id}`}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                cursor: 'pointer',
                background: here ? '#36d07a' : '#101013',
                color: here ? '#07140d' : '#fff',
                border: here ? '2px solid #36d07a' : '2px solid rgba(255,255,255,0.10)',
                /* Dimmed, not disabled. A channel already in another
                   slot is still a legal choice - tapping it swaps the
                   two - so greying it out to mean "taken" would be
                   saying something false about what the tap does. */
                opacity: elsewhere ? 0.55 : 1,
                fontFamily: 'Orbitron, sans-serif',
                fontSize: 13,
                outline: 'none',
              }}
            >
              {r.badge}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ReadoutPicker;
