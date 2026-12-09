const CONFIG = {
  // Honda Identity Service (HIDAS)
  identityHost: "https://identity.services.honda.com",
  clientId: "AcuraEVAndroidAppPrOd0083",
  clientSecret: "q4w5hzeqkFVMPQaeKuil",

  // Honda Web Services
  wscHost: "https://wsc.hondaweb.com",

  // AWS IoT MQTT endpoint
  mqttHost: "am7ptks1rwalc-ats.iot.us-east-2.amazonaws.com",
  mqttAuthorizerName: "CPSD-IOT-CustAuthorizer-prod",

  // Common headers
  commonHeaders: {
    "hondaHeaderType.country_code": "US",
    "hondaHeaderType.language_code": "en",
    "hondaHeaderType.businessId": "ACURA EV",
    "User-Agent": "okhttp/4.12.0",
  },

  // Dashboard filters - all the data points to request
  dashboardFilters: [
    "DigitalTwin",
    "EV BATTERY LEVEL",
    "EV CHARGE STATE",
    "EV PLUG STATE",
    "EV PLUG VOLTAGE",
    "GET COMMUTE SCHEDULE",
    "HIGH VOLTAGE BATTERY PRECONDITIONING STATUS",
    "VEHICLE RANGE",
    "odometer",
    "tireStatus",
    "HV BATTERY CHARGE COMPLETE TIME",
    "TARGET CHARGE LEVEL SETTINGS",
    "GET CHARGE MODE",
    "CABIN PRECONDITIONING TEMP CUSTOM SETTING",
    "CHARGER POWER LEVEL",
    "HANDS FREE CALLING",
    "ENERGY EFFICIENCY",
  ],
};

const DEBUG = ["true", "1", "yes"].includes(
  (process.env.DEBUG || "").toLowerCase()
);

// Mask the VIN in log output, so logs can be shared safely. Credit: tusc's fork.
const vinMasks = [];
function setLogVin(vin) {
  if (!vin || vin.length < 6 || vinMasks.some((m) => m.vin === vin)) return;
  vinMasks.push({ vin, pattern: new RegExp(vin.replace(/[^A-Za-z0-9]/g, ""), "gi"), mask: `VIN…${vin.slice(-4)}` });
}

function log(msg) {
  const ts = new Date().toISOString();
  let text = String(msg);
  for (const { pattern, mask } of vinMasks) text = text.replace(pattern, mask);
  console.log(`[${ts}] ${text}`);
}

function debug(msg) {
  if (DEBUG) log(`[DEBUG] ${msg}`);
}

module.exports = { CONFIG, log, debug, setLogVin };
