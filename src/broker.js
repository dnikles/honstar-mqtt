const mqtt = require("mqtt");
const { log, debug } = require("./config");

function connectBroker(mqttUrl, { willTopic } = {}) {
  return new Promise((resolve, reject) => {
    log(`Connecting to MQTT broker...`);
    debug(`Broker URL: ${mqttUrl.replace(/\/\/.*@/, "//***@")}`);

    const client = mqtt.connect(mqttUrl, {
      clientId: `honstar-mqtt-${Date.now()}`,
      clean: true,
      keepalive: 60,
      reconnectPeriod: 5000,
      // If the process dies without a clean shutdown, the broker marks all
      // entities unavailable instead of leaving stale values looking live.
      ...(willTopic && {
        will: { topic: willTopic, payload: "false", retain: true, qos: 1 },
      }),
    });

    client.on("connect", () => {
      log("Connected to MQTT broker");
      // Clear the last-will "false" the broker may have sent during an outage
      if (willTopic) client.publish(willTopic, "true", { retain: true, qos: 1 });
      resolve(client);
    });

    client.on("reconnect", () => {
      debug("Reconnecting to MQTT broker...");
    });

    client.on("error", (err) => {
      // Connection failures can arrive with an empty message (e.g. an
      // AggregateError from Node), so fall back to the error code.
      const detail = err.message || err.code || err.errors?.map((e) => e.message).join("; ") || String(err);
      log(`MQTT broker error: ${detail}`);
    });

    client.on("offline", () => {
      debug("MQTT broker connection offline");
    });

    // Timeout initial connection after 30 seconds
    setTimeout(() => {
      if (!client.connected) {
        client.end(true);
        reject(new Error("MQTT broker connection timed out after 30s"));
      }
    }, 30000);
  });
}

function publishData(brokerClient, vin, dashboard) {
  const topic = `honstar-mqtt/${vin}/data`;
  const payload = JSON.stringify(dashboard);
  brokerClient.publish(topic, payload, { retain: true, qos: 1 }, (err) => {
    if (err) {
      log(`Failed to publish to ${topic}: ${err.message}`);
    } else {
      log(`Published dashboard data to ${topic}`);
    }
  });
}

// Read the retained value of a topic (e.g. our own last published state),
// resolving null if nothing arrives within timeoutMs.
function readRetained(brokerClient, topic, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const finish = (value) => {
      clearTimeout(timer);
      brokerClient.removeListener("message", handler);
      brokerClient.unsubscribe(topic);
      resolve(value);
    };
    const handler = (t, message, packet) => {
      if (t === topic && packet.retain) finish(message.toString());
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    brokerClient.on("message", handler);
    brokerClient.subscribe(topic, { qos: 1 });
  });
}

module.exports = { connectBroker, publishData, readRetained };
