// Interpreting Honda's climate status.
//
// Honda's getClimateStatus keeps answering "ON" for a while after a climate
// session has ended (seen 15+ minutes past the 60-minute limit, and while the
// car was being driven). It also returns when climate was started, and a
// session can't run longer than CLIMATE_MAX_MS, so an "ON" whose start time is
// older than that is stale.

const CLIMATE_MAX_MS = 60 * 60 * 1000;
const ON_VALUES = ["ON", "ACTIVE", "RUNNING", "STARTED"];
const OFF_VALUES = ["OFF", "INACTIVE", "STOPPED"];

// Honda sends offsets like "+0000"; make them "+00:00" so Date parses them everywhere
function parseHondaTime(s) {
  if (!s) return null;
  const t = Date.parse(String(s).replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
  return Number.isNaN(t) ? null : t;
}

/**
 * @param {string|null} status    Honda's climateStatus, e.g. "ON" / "OFF"
 * @param {string|null} startTime Honda's climateStartTime
 * @param {number} now            current time (ms)
 * @returns {{ on: boolean|null, remainingMs: number|null, reason: string }}
 *   on: true/false, or null when the status is unrecognized (leave the switch as-is).
 *   remainingMs: for a live session, time until the 60-minute limit.
 */
function interpretClimateStatus(status, startTime, now) {
  const s = String(status ?? "").toUpperCase();
  if (OFF_VALUES.includes(s)) return { on: false, remainingMs: null, reason: "off" };
  if (!ON_VALUES.includes(s)) return { on: null, remainingMs: null, reason: "unrecognized" };

  const started = parseHondaTime(startTime);
  if (started == null) return { on: true, remainingMs: null, reason: "on (no start time)" };

  const remainingMs = started + CLIMATE_MAX_MS - now;
  if (remainingMs <= 0) return { on: false, remainingMs: null, reason: "stale on (started over 60 min ago)" };
  return { on: true, remainingMs, reason: "on" };
}

module.exports = { interpretClimateStatus, parseHondaTime, CLIMATE_MAX_MS };
