// Home vs away charge targets.
//
// With location-based charging on, the vehicle keeps one target charge level
// for its home location and another for everywhere else. The dashboard only
// reports the one that applies where the car is (as
// generalAwayTargetChargeLevel), plus a flag saying whether it's at home.
// Setting the target changes only the one for the car's current location.
//
// We remember the last value seen for each, so both can be shown.

/**
 * @param {{home: number|null, away: number|null, lastAtHome: boolean|null, lastReading?: object}} state
 * @param {{atHome: boolean|null, target: number|null}} reading  one poll
 * @returns new state
 *
 * Around arrival and departure the home flag and the target don't always
 * switch on the same poll (e.g. "away" with the home value for one poll), so a
 * value is only recorded once the same flag and target are seen on two polls
 * in a row.
 */
function updateTargets(state, { atHome, target }) {
  const prev = state.lastReading;
  const next = { ...state, lastAtHome: atHome, lastReading: { atHome, target } };
  if (atHome == null || target == null) return next;
  if (prev && prev.atHome === atHome && prev.target === target) {
    if (atHome) next.home = target;
    else next.away = target;
  }
  return next;
}

// After a successful set command: it applied to where the car is now
function recordSetTarget(state, value) {
  if (state.lastAtHome == null) return state;
  return state.lastAtHome ? { ...state, home: value } : { ...state, away: value };
}

function targetAttributes(state) {
  return {
    applies_to: state.lastAtHome == null ? "Unknown" : state.lastAtHome ? "Home" : "Away",
    home_target: state.home,
    away_target: state.away,
  };
}

// Restore from our own retained attributes payload
function restoreTargets(json) {
  try {
    const a = JSON.parse(json);
    const num = (v) => (typeof v === "number" ? v : null);
    return { home: num(a.home_target), away: num(a.away_target), lastAtHome: null, lastReading: null };
  } catch {
    return { home: null, away: null, lastAtHome: null, lastReading: null };
  }
}

module.exports = { updateTargets, recordSetTarget, targetAttributes, restoreTargets };
