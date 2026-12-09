const { v4: uuidv4 } = require("uuid");
const { CONFIG, log, debug, setLogVin } = require("./config");

function hondaHeaders(accessToken, overrides = {}) {
  return {
    ...CONFIG.commonHeaders,
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${accessToken}`,
    "hondaHeaderType.version": "1.0",
    "hondaHeaderType.siteId": "18d216af12884813987e6b7f75a005a1",
    "hondaHeaderType.systemId": "com.honda.hondalink.cv_android",
    "hondaHeaderType.clientType": "Mobile",
    "hondaHeaderType.messageId": "S-1",
    "hondaHeaderType.collectedTimeStamp": new Date().toISOString(),
    ...overrides,
  };
}

async function request(url, options = {}) {
  const resp = await fetch(url, {
    ...options,
    headers: {
      ...CONFIG.commonHeaders,
      ...options.headers,
    },
    signal: options.signal || AbortSignal.timeout(30000),
  });

  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  if (!resp.ok && resp.status !== 101) {
    throw new Error(
      `HTTP ${resp.status} ${resp.statusText}: ${JSON.stringify(data)}`
    );
  }

  return data;
}

async function registerClient() {
  log("Registering client...");
  const body = `client_id=${CONFIG.clientId}&client_secret=${CONFIG.clientSecret}`;

  const data = await request(
    `${CONFIG.identityHost}/hidas/rs/client/register`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }
  );

  const key = data.clientregistrationkey?.client_reg_key;
  if (!key) throw new Error("Failed to get client_reg_key");
  debug(`client_reg_key: ${key}`);
  return key;
}

async function generateToken(clientRegKey, username, password) {
  log("Authenticating...");
  const body = new URLSearchParams({
    client_reg_key: clientRegKey,
    device_description: "NodeJS_AcuraEV_Client",
    username,
    password,
  }).toString();

  const data = await request(
    `${CONFIG.identityHost}/hidas/rs/token/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }
  );

  if (data.request_status !== "success") {
    throw new Error(`Auth failed: ${JSON.stringify(data)}`);
  }

  const token = data.token.access_token;
  const hidasIdent = data.user.hidas_ident;
  log(
    `Authenticated as ${data.user.first_name} ${data.user.last_name}`
  );
  debug(`access_token: ${token.substring(0, 10)}...`);
  debug(`hidas_ident: ${hidasIdent}`);
  return { accessToken: token, hidasIdent, user: data.user };
}

async function getVehicles(accessToken, hidasIdent) {
  log("Fetching vehicles...");

  const data = await request(`${CONFIG.wscHost}/REST/NGT/MyVehicle/1.0`, {
    headers: hondaHeaders(accessToken, {
      "hondaHeaderType.version": "2.0",
      "hondaHeaderType.siteId": "00e0e97f0fb543208a918fc946dea334",
      "hondaHeaderType.messageId": uuidv4(),
      "hondaHeaderType.systemId": "com.honda.dealer.cv_android",
      "hondaHeaderType.userId": hidasIdent,
    }),
  });

  if (data.status !== "SUCCESS" || !data.vehicleInfo?.length) {
    throw new Error(`No vehicles found: ${JSON.stringify(data)}`);
  }

  const vehicles = data.vehicleInfo;
  for (const v of vehicles) setLogVin(v.VIN);
  for (const v of vehicles) {
    log(
      `Found vehicle: ${v.ModelYear} ${v.DivisionName} ${v.ModelCode} (${v.VIN})`
    );
  }
  return vehicles;
}

async function getCigToken(accessToken, hidasIdent, vin) {
  debug("Getting CIG token for MQTT...");

  const data = await request(
    `${CONFIG.wscHost}/REST/CIG/services/1.0/token`,
    {
      method: "POST",
      headers: hondaHeaders(accessToken, {
        "hondaHeaderType.userId": hidasIdent,
        "hondaHeaderType.hidasId": hidasIdent,
        "hondaHeaderType.messageId": uuidv4().toUpperCase(),
        "hondaHeaderType.siteId": "b407a3025b374f668475e97d2e750816",
      }),
      body: JSON.stringify({ device: vin }),
    }
  );

  if (data.status !== "Success") {
    throw new Error(`CIG token failed: ${JSON.stringify(data)}`);
  }

  const { token, tokenSignature } = data.responseBody;
  debug(`CIG JWT: ${token.substring(0, 40)}...`);
  return { cigToken: token, cigSignature: tokenSignature };
}

const HTTP_TIMEOUT_MS = 30000;

// Current cabin climate status as Honda's servers know it.
// Returns { status, startTime } (e.g. { status: "OFF", startTime: "2026-12-06T15:08:48.087+0000" }).
async function getClimateStatus(accessToken, vin) {
  const data = await request(`${CONFIG.wscHost}/REST/NGT/getClimateStatus/1.0/${vin}`, {
    headers: hondaHeaders(accessToken, { "hondaHeaderType.messageId": uuidv4() }),
  });
  debug(`Climate status response: ${JSON.stringify(data)}`);
  const body = data?.climateStatus != null ? data : data?.responseBody;
  return { status: body?.climateStatus ?? null, startTime: body?.climateStartTime ?? null };
}

// POST to an HWS endpoint with a timeout. Returns { resp, data } where data is
// parsed JSON, or {} if the body was not JSON (e.g. an HTML error page).
async function hwsPost(path, accessToken, body, headerOverrides = {}) {
  const resp = await fetch(`${CONFIG.wscHost}${path}`, {
    method: "POST",
    headers: hondaHeaders(accessToken, headerOverrides),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const text = await resp.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    debug(`Non-JSON response from ${path} (HTTP ${resp.status}): ${text.substring(0, 200)}`);
  }
  return { resp, data };
}

const errorMessage = (resp, data) =>
  data.responseBody?.errorMessage || data.status || resp.statusText;

// Send a single async vehicle command and return its cigServiceRequestId.
async function sendCommand(label, path, accessToken, body) {
  const { resp, data } = await hwsPost(path, accessToken, body);

  if (resp.status === 400) {
    throw new Error(`${label} failed: ${data.responseBody?.errorMessage || "Bad request"}`);
  }
  if (resp.ok && (data.status === "IN_PROGRESS" || data.status === "success")) {
    const reqId = data.responseBody?.cigServiceRequestId;
    debug(`${label} request ID: ${reqId}`);
    return reqId;
  }
  throw new Error(`${label} failed (HTTP ${resp.status}): ${errorMessage(resp, data)}`);
}

async function retry(label, maxRetries, retryDelay, cancelSignal, fn) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (cancelSignal?.cancelled) return null;
    try {
      return await fn();
    } catch (err) {
      log(`${label} attempt ${attempt}/${maxRetries} failed: ${err.message}`);
    }
    if (attempt < maxRetries) {
      if (cancelSignal?.cancelled) return null;
      await new Promise((r) => setTimeout(r, retryDelay));
    }
  }
  throw new Error(`${label} failed after ${maxRetries} attempts`);
}

async function requestDashboard(
  accessToken,
  vin,
  { maxRetries = 5, retryDelay = 5000, cancelSignal = null } = {}
) {
  debug("Requesting dashboard data (async)...");
  return retry("Dashboard request", maxRetries, retryDelay, cancelSignal, async () => {
    const { resp, data } = await hwsPost(
      "/REST/NGT/CIG/dbd/async",
      accessToken,
      { device: vin, filters: CONFIG.dashboardFilters },
      { "hondaHeaderType.messageId": "I-13" }
    );
    if (resp.ok && data.status === "success") {
      debug(`Request ID: ${data.responseBody.cigServiceRequestId}`);
      return data.responseBody.cigServiceRequestId;
    }
    throw new Error(`HTTP ${resp.status}: ${errorMessage(resp, data)}`);
  });
}

async function requestSetTargetChargeLevel(
  accessToken,
  vin,
  level,
  { maxRetries = 3, retryDelay = 5000 } = {}
) {
  log(`Requesting target charge level set to ${level}%...`);
  return retry("Set target charge", maxRetries, retryDelay, null, () =>
    sendCommand("Set target charge", "/REST/NGT/TargetChargeLevel/1.0", accessToken, {
      device: vin,
      targetChargeLevel: level,
    })
  );
}

function climateBody(vin, pin, temperature, on) {
  return {
    device: vin,
    extend: false,
    pin,
    vehicleControl: {
      acSetting: {
        acDefSetting: on ? "autoOn" : "autoOff",
        acTempVal: String(temperature),
      },
    },
  };
}

async function requestStartClimate(accessToken, vin, pin, temperature) {
  log(`Requesting climate start (${temperature}°F)...`);
  return sendCommand("Climate start", "/REST/NGT/CIG/eng/async/srt", accessToken,
    climateBody(vin, pin, temperature, true));
}

async function requestStopClimate(accessToken, vin, pin, temperature) {
  log("Requesting climate stop...");
  return sendCommand("Climate stop", "/REST/NGT/CIG/eng/async/sop", accessToken,
    climateBody(vin, pin, temperature, false));
}

async function requestLockDoors(accessToken, vin, pin) {
  log("Requesting door lock...");
  return sendCommand("Door lock", "/REST/NGT/CIG/lk/async/alk", accessToken, {
    delay: { unit: "Minutes", value: 2 },
    device: vin,
    pin,
  });
}

async function requestUnlockDoors(accessToken, vin, pin) {
  log("Requesting door unlock...");
  return sendCommand("Door unlock", "/REST/NGT/CIG/lk/async/dulk", accessToken, {
    device: vin,
    pin,
  });
}

async function requestStopCharging(accessToken, vin) {
  log("Requesting stop charging...");
  return sendCommand("Stop charging", "/REST/NGT/ManageCharge/1.0", accessToken, {
    command: "stopFastCharge",
    device: vin,
  });
}

// Car finder: action is "lgt" (flash lights), "hrn" (honk horn) or "sop" (stop both)
const HORN_LIGHT_LABELS = { lgt: "Flash lights", hrn: "Honk horn", sop: "Stop horn/lights" };

// Start charging, as sent by the official app's "Start Charge" button: not a
// start verb but a charging-profile update to CHARGE_NOW (so it also overrides
// a charging schedule). Credit: jc22zhao's fork, confirmed on a vehicle.
async function requestStartCharging(accessToken, vin) {
  log("Requesting start charging...");
  return sendCommand("Start charging", "/REST/NGT/ManageCharge/1.0", accessToken, {
    command: "updateProfile",
    device: vin,
    chargingProfile: { chargeMode: "CHARGE_NOW", rateType: "PEAK" },
  });
}

async function requestHornLights(accessToken, vin, pin, action) {
  const label = HORN_LIGHT_LABELS[action];
  if (!label) throw new Error(`Invalid horn/lights action: ${action}`);
  log(`Requesting ${label.toLowerCase()}...`);
  return sendCommand(label, `/REST/NGT/CIG/cfhl/async/${action}`, accessToken, {
    device: vin,
    pin,
  });
}

async function requestLocateVehicle(accessToken, vin, pin) {
  log("Requesting vehicle location...");
  return sendCommand("Locate vehicle", "/REST/NGT/CIG/cfl/async", accessToken, {
    device: vin,
    pin,
  });
}

module.exports = {
  registerClient,
  generateToken,
  getVehicles,
  getCigToken,
  requestDashboard,
  requestSetTargetChargeLevel,
  requestStartClimate,
  requestStopClimate,
  requestLockDoors,
  requestUnlockDoors,
  requestStopCharging,
  requestLocateVehicle,
  requestHornLights,
  requestStartCharging,
  getClimateStatus,
};
