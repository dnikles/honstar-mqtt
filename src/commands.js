const { log, debug } = require("./config");
const { getAwsClient, extendConnectionDeadline } = require("./aws-mqtt");
const {
  requestSetTargetChargeLevel,
  requestStartClimate,
  requestStopClimate,
  requestLockDoors,
  requestUnlockDoors,
  requestStopCharging,
  requestLocateVehicle,
  requestHornLights,
  requestStartCharging,
} = require("./api");

/**
 * Helper: wait for an MQTT response matching a topic filter.
 * Fails fast if the connection drops instead of waiting for the full timeout.
 */
function waitForMqttResponse(awsClient, topicFilter, verifyTimeout, parseResponse) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `Timed out waiting for ${topicFilter} confirmation (${verifyTimeout / 1000}s)`
        )
      );
    }, verifyTimeout);

    function cleanup() {
      clearTimeout(timeout);
      awsClient.removeListener("message", handler);
      awsClient.removeListener("close", onClose);
    }

    function onClose() {
      cleanup();
      reject(new Error("MQTT connection lost"));
    }

    function handler(topic, message) {
      if (!topic.includes(topicFilter)) return;

      try {
        const payload = JSON.parse(message.toString());
        const reported = payload.state?.reported;
        if (!reported) return;

        const result = parseResponse(reported);
        if (result !== undefined) {
          cleanup();
          if (result instanceof Error) {
            reject(result);
          } else {
            resolve(result);
          }
        }
      } catch {
        // ignore parse errors
      }
    }

    awsClient.on("message", handler);
    awsClient.on("close", onClose);
  });
}

function parseStatusResponse(label) {
  return (reported) => {
    debug(`${label} response: ${reported.status} (${reported.cigServiceRequestId})`);

    if (reported.status === "SUCCESS") return true;
    if (reported.status !== "IN_PROGRESS" && reported.status !== "PENDING") {
      return new Error(`${label} failed with status: ${reported.status}`);
    }
    return undefined; // keep waiting
  };
}

/**
 * Common command executor: HTTP request → MQTT wait → retry with deadline extension.
 */
async function executeCommand({
  name,
  httpRequest,
  topicFilter,
  parseResponse,
  timeout = 60000,
  maxAttempts = 3,
  retryDelay = 10000,
  nonRetryableErrors = [],
}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const awsClient = await getAwsClient();
    extendConnectionDeadline(timeout + 60000);
    try {
      await httpRequest();
      return await waitForMqttResponse(awsClient, topicFilter, timeout, parseResponse);
    } catch (err) {
      if (nonRetryableErrors.some((msg) => err.message.includes(msg))) throw err;
      log(`${name} attempt ${attempt}/${maxAttempts} failed: ${err.message}`);
      if (attempt < maxAttempts) {
        log("Retrying in 10 seconds...");
        await new Promise((r) => setTimeout(r, retryDelay));
      }
    }
  }
  throw new Error(`Failed to ${name} after ${maxAttempts} attempts`);
}

async function setTargetChargeLevel(
  getToken,
  vin,
  level,
  { maxAttempts = 5, verifyTimeout = 60000 } = {}
) {
  level = Math.round(level);
  if (level < 50 || level > 100) {
    throw new Error(`Invalid charge level: ${level} (must be 50-100)`);
  }

  log(`Setting target charge level to ${level}%...`);

  await executeCommand({
    name: "set target charge level",
    httpRequest: () => requestSetTargetChargeLevel(getToken(), vin, level),
    topicFilter: "CHARGEMANAGEMENT_TARGETCHARGELEVEL_ASYNC",
    parseResponse: parseStatusResponse("Charge level"),
    timeout: verifyTimeout,
    maxAttempts,
  });

  log(`Target charge level set to ${level}%`);
  return true;
}

async function startClimate(
  getToken,
  vin,
  pin,
  temperature,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log(`Starting climate preconditioning (${temperature}°F)...`);

  await executeCommand({
    name: "start climate",
    httpRequest: () => requestStartClimate(getToken(), vin, pin, temperature),
    topicFilter: "ENGINE_START_STOP_ASYNC",
    parseResponse: parseStatusResponse("Climate start"),
    timeout: verifyTimeout,
    maxAttempts,
    nonRetryableErrors: ["Pin does not match"],
  });

  log(`Climate preconditioning started at ${temperature}°F`);
  return true;
}

async function stopClimate(
  getToken,
  vin,
  pin,
  temperature,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log(`Stopping climate preconditioning...`);

  await executeCommand({
    name: "stop climate",
    httpRequest: () => requestStopClimate(getToken(), vin, pin, temperature),
    topicFilter: "ENGINE_START_STOP_ASYNC",
    parseResponse: parseStatusResponse("Climate stop"),
    timeout: verifyTimeout,
    maxAttempts,
    nonRetryableErrors: ["Pin does not match"],
  });

  log(`Climate preconditioning stopped`);
  return true;
}

async function lockDoors(
  getToken,
  vin,
  pin,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log("Locking doors...");

  await executeCommand({
    name: "lock doors",
    httpRequest: () => requestLockDoors(getToken(), vin, pin),
    topicFilter: "LOCK_ASYNC",
    timeout: verifyTimeout,
    maxAttempts,
    nonRetryableErrors: ["Pin does not match"],
    parseResponse: (reported) => {
      // Only handle lock responses (not unlock)
      if (
        reported.cigServiceRequestId &&
        !reported.cigServiceRequestId.startsWith("lockDoor")
      )
        return undefined;

      debug(
        `Lock response: ${reported.status} (${reported.cigServiceRequestId})`
      );

      if (reported.status === "SUCCESS") return true;
      if (reported.status !== "IN_PROGRESS" && reported.status !== "PENDING") {
        return new Error(`Door lock failed with status: ${reported.status}`);
      }
      return undefined;
    },
  });

  log("Doors locked");
  return true;
}

async function unlockDoors(
  getToken,
  vin,
  pin,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log("Unlocking doors...");

  await executeCommand({
    name: "unlock doors",
    httpRequest: () => requestUnlockDoors(getToken(), vin, pin),
    topicFilter: "LOCK_ASYNC",
    timeout: verifyTimeout,
    maxAttempts,
    nonRetryableErrors: ["Pin does not match"],
    parseResponse: (reported) => {
      // Only handle unlock responses (not lock)
      if (
        reported.cigServiceRequestId &&
        !reported.cigServiceRequestId.startsWith("unlockDoor")
      )
        return undefined;

      debug(
        `Unlock response: ${reported.status} (${reported.cigServiceRequestId})`
      );

      if (reported.status === "SUCCESS") return true;
      if (reported.status !== "IN_PROGRESS" && reported.status !== "PENDING") {
        return new Error(`Door unlock failed with status: ${reported.status}`);
      }
      return undefined;
    },
  });

  log("Doors unlocked");
  return true;
}

async function locateVehicle(
  getToken,
  vin,
  pin,
  { maxAttempts = 3, verifyTimeout = 120000 } = {}
) {
  log("Locating vehicle...");

  const result = await executeCommand({
    name: "locate vehicle",
    httpRequest: () => requestLocateVehicle(getToken(), vin, pin),
    topicFilter: "CARFINDER_LOCATION_ASYNC",
    timeout: verifyTimeout,
    maxAttempts,
    // Honda allows one locate per 10 minutes; retrying sooner can't succeed
    nonRetryableErrors: ["Pin does not match", "limited to once every"],
    parseResponse: (reported) => {
      debug(
        `Locate response: ${reported.status} (${reported.cigServiceRequestId})`
      );

      if (reported.status === "SUCCESS") return reported.responseBody;
      if (reported.status !== "IN_PROGRESS" && reported.status !== "PENDING") {
        return new Error(
          `Locate vehicle failed with status: ${reported.status}`
        );
      }
      return undefined;
    },
  });

  const gps = result?.gpsData?.coordinate;
  if (gps) {
    log(`Vehicle located: ${gps.latitude}, ${gps.longitude}`);
  } else {
    log("Vehicle located (no GPS data in response)");
  }
  return result;
}

async function stopCharging(
  getToken,
  vin,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log("Stopping charging...");

  await executeCommand({
    name: "stop charging",
    httpRequest: () => requestStopCharging(getToken(), vin),
    topicFilter: "CHARGEMANAGEMENT_STOPFASTCHARGE_ASYNC",
    parseResponse: parseStatusResponse("Stop charging"),
    timeout: verifyTimeout,
    maxAttempts,
  });

  log("Charging stopped");
  return true;
}

// action: "lgt" (flash lights), "hrn" (honk horn) or "sop" (stop both).
// Only one attempt by default: if a confirmation is merely slow, retrying
// would honk the horn again.
async function hornLights(
  getToken,
  vin,
  pin,
  action,
  { maxAttempts = 1, verifyTimeout = 60000 } = {}
) {
  await executeCommand({
    name: `horn/lights (${action})`,
    httpRequest: () => requestHornLights(getToken(), vin, pin, action),
    topicFilter: "CARFINDER_HORN_LIGHT_ASYNC",
    parseResponse: parseStatusResponse("Horn/lights"),
    timeout: verifyTimeout,
    maxAttempts,
    nonRetryableErrors: ["Pin does not match"],
  });
  log(`Horn/lights command (${action}) confirmed by vehicle`);
  return true;
}

// SUCCESS means the car accepted the Charge Now profile, not that current is
// flowing: a charger that is itself off or scheduled still gives SUCCESS.
async function startCharging(
  getToken,
  vin,
  { maxAttempts = 3, verifyTimeout = 60000 } = {}
) {
  log("Starting charging...");
  await executeCommand({
    name: "start charging",
    httpRequest: () => requestStartCharging(getToken(), vin),
    topicFilter: "CHARGEMANAGEMENT_UPDATEPROFILE_ASYNC",
    parseResponse: parseStatusResponse("Start charging"),
    timeout: verifyTimeout,
    maxAttempts,
  });
  log("Charging start accepted by vehicle");
  return true;
}

module.exports = {
  startCharging,
  hornLights,
  setTargetChargeLevel,
  startClimate,
  stopClimate,
  lockDoors,
  unlockDoors,
  stopCharging,
  locateVehicle,
};
