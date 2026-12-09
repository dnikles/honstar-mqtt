> [!NOTE]
> This is a community fork of [tsightler/honstar-mqtt](https://github.com/tsightler/honstar-mqtt), which was archived because its author no longer owns the vehicle. Thanks to @tsightler for the original work, and to the [tusc](https://github.com/tusc/honstar-mqtt), [jc22zhao](https://github.com/jc22zhao/honstar-mqtt), and [avtechtimm](https://github.com/avtechtimm/honstar-mqtt) forks for several improvements adopted here. See [CHANGELOG.md](CHANGELOG.md) for what changed in the fork.

# HOnStar MQTT Gateway

HOnStar-MQTT is a small Node.js application that bridges connected vehicle data from Honda/Acura EVs based on the General Motors BEV3 platform (Honda Prologue/Acura ZDX) to MQTT.  These vehicles use a Honda Web Services (HWS) API layer over the top of more traditional GM Onstar service, thus the "HOnStar" name.  It will use the HWS API to poll for vehicle status (battery, range, tire pressures, charging, odometer) and publish this data to simple MQTT topics, while also accepting MQTT commands for the target charge level, stopping a charge, climate preconditioning, door locks, horn and lights, and locating the vehicle.

The application has full support for Home Assistant MQTT discovery, and can run as a Home Assistant App (previously called addons) making it easy to get this data into Home Assistant and, from there, use automations for schedules or export the capabilities to other automation platforms such as Amazon Alexa, Google Home, or Apple Homekit.


## Features

- Battery level (SOC) and range, as reported by the vehicle
- Plug state and charging state
- Set target charge level (50-100%), start charging, and stop an active charge
- Charge completion time and estimated charge rate (kW)
- Charge mode, charge-limited reason, and battery preconditioning status
- Climate preconditioning start/stop with temperature control, synced with Honda's reported status
- Lock/Unlock
- Flash lights / honk horn
- Odometer
- Tire pressures with warning states and recommended pressures
- Vehicle location (updated on startup, on odometer change, or on demand via a button)
- Home Assistant MQTT discovery (automatic entity creation), re-sent when Home Assistant or the broker restarts
- On-demand refresh, and a Last Updated sensor showing when the vehicle's data is from
- Configurable poll interval (900 seconds minimum)

## Notes

### PIN
Your HondaLink PIN (`hws_pin` / `HWS_PIN`) is required for climate, lock/unlock, horn/lights, and vehicle location, including the automatic location updates. Without it those features are unavailable; battery, charging, tire, and odometer data still work.

### Charge completion time and rate
The completion time comes from the vehicle and should match the time shown in the official app. If the vehicle's time looks stale, the gateway calculates one from the estimated charge rate instead.

The vehicle does not report charging power. The estimated charge rate is calculated from the battery capacity, current and target SOC, the vehicle's completion time, and how SOC and range change between polls, with outliers filtered out. Since polling only happens every 15 minutes, and completion time is only accurate to 15 minutes, it will never be exact. For home (AC) charging it adds 5% for charging overhead and is capped at 10.5 kW.

### Home and away charge targets
With location-based charging on (the vehicle reports this; it's not shown in the Honda app), the vehicle keeps **separate target charge levels for its home location and for everywhere else**:

- **Target Charge Level** shows the target for where the car is right now, so it changes as the car comes and goes.
- **Setting it changes only the target for the car's current location.** To change both, set it once while the car is home and once while it's away.
- The entity's attributes show which one applies (`applies_to`: Home/Away) and the last value seen for each (`home_target`, `away_target`). Each fills in once the car has been in that location for two polls.

### Locks
The API does not return real-time lock state, if you lock the vehicle with the API and someone unlocks it with the keyfob, the unlock state will not be reflected in the app.  Because of this, the Home Assistant lock only shows the locked/unlocked state for two minutes after sending a command, then reverts to unknown.  This makes it work easier with voice assistants since you can always tell it to lock/unlock as some devices will not resend the lock/unlock command if it thinks the device is already locked/unlocked.

### Location
Vehicle location is automatically updated on startup and whenever the polling loop detects an odometer change, meaning the vehicle has moved.  There is also a button entity available to trigger a location update on demand.  Honda limits location requests to one every 10 minutes; requests within that window are skipped or refused.

## Installation

### Home Assistant Addon

[![Add repository to your Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdnikles%2Fhonstar-mqtt)
[![Open the add-on in your Home Assistant](https://my.home-assistant.io/badges/supervisor_addon.svg)](https://my.home-assistant.io/redirect/supervisor_addon/?addon=406e5f2b_honstar-mqtt&repository_url=https%3A%2F%2Fgithub.com%2Fdnikles%2Fhonstar-mqtt)

1. Click the first button above to add this repository to your Home Assistant. Or add it by hand: go to **Settings > Apps > Install App**, open the **three-dot menu** (top right), select **Repositories**, and add:
   ```
   https://github.com/dnikles/honstar-mqtt
   ```
2. Click the second button to open **HOnStar MQTT** (or find it in the add-on store) and click **Install**
3. Go to the addon **Configuration** tab and fill in your settings:
   - **hws_email** — Your Honda/Acura account email
   - **hws_password** — Your Honda/Acura account password
   - **hws_pin** — Your HondaLink PIN (required for climate, locks, horn/lights, and location)
   - **vin** — Your vehicle's VIN (optional, defaults to first vehicle)
   - **mqtt_url** — MQTT broker URL (leave the default to auto-configure from the Mosquitto broker add-on; if that fails, restart Mosquitto or enter the URL, e.g. `mqtt://user:pass@core-mosquitto:1883`)
   - **poll_interval** — Seconds between vehicle polls (minimum/default: 900)
   - **debug** — Enable debug logging (default: false)
4. Click **Start**

The addon will automatically connect to your MQTT broker and create Home Assistant entities via MQTT discovery.

Home Assistant builds the add-on from this repository's source when you install or update it, so the first install takes a few minutes. To update, bump `version` in `config.yaml`, push, then click **Check for updates** in the add-on store.

### Docker

Build the image from this repository, then run it:

```bash
docker build -t honstar-mqtt .
docker run -d \
  --name honstar-mqtt \
  --restart unless-stopped \
  -e HWS_USERNAME="your@email.com" \
  -e HWS_PASSWORD="yourpassword" \
  -e HWS_PIN="1234" \
  -e VIN="YOUR_VIN" \
  -e MQTT_URL="mqtt://user:password@mqtt-broker:1883" \
  -e POLL_INTERVAL=900 \
  -e DEBUG=false \
  honstar-mqtt
```

#### Docker Compose

```yaml
services:
  honstar-mqtt:
    build: .
    container_name: honstar-mqtt
    restart: unless-stopped
    environment:
      - HWS_USERNAME=your@email.com
      - HWS_PASSWORD=yourpassword
      - HWS_PIN=1234
      - VIN=YOUR_VIN
      - MQTT_URL=mqtt://user:password@mqtt-broker:1883
      - POLL_INTERVAL=900
      - DEBUG=false
```

### Standalone (Node.js)

```bash
npm install
```

#### Command Line

```bash
MQTT_URL="mqtt://user:password@localhost:1883" node index.js <email> <password> [vin]
```

#### Environment Variables

```bash
export HWS_USERNAME="your@email.com"
export HWS_PASSWORD="yourpassword"
export HWS_PIN="1234"
export VIN="YOUR_VIN"
export MQTT_URL="mqtt://user:password@localhost:1883"
export POLL_INTERVAL=900

node index.js
```

You can also put these in a `.env` file in the project folder; see `.env.example`.

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `HWS_USERNAME` | Yes | Honda/Acura account email |
| `HWS_PASSWORD` | Yes | Honda/Acura account password |
| `HWS_PIN` | No | HondaLink PIN (required for climate, locks, horn/lights, and location) |
| `VIN` | No | Vehicle VIN (defaults to first vehicle on account) |
| `MQTT_URL` | Yes | MQTT broker URL (e.g. `mqtt://user:pass@host:1883`) |
| `POLL_INTERVAL` | No | Seconds between polls (minimum/default: 900) |
| `DEBUG` | No | Enable debug logging (default: false) |

## Home Assistant Entities

Once running, the following entities are automatically created via MQTT discovery:

| Entity | Type | Description |
|--------|------|-------------|
| Battery Level | Sensor | State of charge (%) |
| Range | Sensor | Range reported by the vehicle (mi) |
| Odometer | Sensor | Total odometer (mi) |
| Charge State | Binary Sensor | Charging or not |
| Plug State | Binary Sensor | Plugged in or not |
| Target Charge Level | Number | Settable charge target (50-100%) for the car's current location; attributes show home and away targets |
| Start Charging | Button | Start charging now; also sets charge mode to Charge Now, overriding a schedule |
| Stop Charging | Button | Stop an active charge session |
| Estimated Charge Completion | Sensor | Time the charge is expected to finish |
| Estimated Charge Rate | Sensor | Estimated charging rate (kW) |
| Charge Mode | Sensor | e.g. Charge Now, or a scheduled mode |
| Charge Limited Reason | Sensor | Why charging is being limited, if it is (e.g. No Action) |
| Battery Preconditioning | Sensor | High-voltage battery preconditioning status |
| Climate Preconditioning | Switch | Start/stop cabin preconditioning; synced with Honda each poll (PIN) |
| Climate Temperature | Number | Preconditioning target temp (60-90°F, remembered across restarts) |
| Door Lock | Lock | Lock/unlock vehicle; shows unknown two minutes after a command (PIN) |
| Flash Lights | Button | Flash the exterior lights (PIN) |
| Honk Horn | Button | Honk the horn (PIN) |
| Stop Horn & Lights | Button | Stop an active horn/lights alert (PIN) |
| Location | Device Tracker | Vehicle GPS location (PIN) |
| Locate Vehicle | Button | Trigger an on-demand location update (PIN) |
| Refresh Now | Button | Poll the vehicle now (ignored within a minute of the last poll) |
| Last Updated | Sensor | When the vehicle's data was last updated (diagnostic) |
| Tire Pressure (x4) | Sensor | Tire pressure (psi), with warning state and recommended pressure as attributes |

### MQTT topics

For use outside Home Assistant, everything is under `honstar-mqtt/<VIN>/`:

- `<entity>/state`: current values (e.g. `ev_battery_level/state`; tire pressures share one JSON topic, `tire_pressure/state`, and location is JSON on `location/state`)
- `<entity>/set`: commands, e.g. `ev_target_charge_level/set` with `80`, `ev_climate/set` with `ON`/`OFF`, `door_lock/set` with `LOCK`/`UNLOCK`, and `honk_horn/set` with `PRESS`
- `data`: the full parsed dashboard as JSON after each poll
- `ev_target_charge_level/attributes`: `{"applies_to": "Home", "home_target": 80, "away_target": 85}`
- `available`: `true`/`false` (set to `false` automatically if the gateway disconnects unexpectedly)
- `status`: `online`/`offline`

## How It Works

The app follows the same authentication and data flow as the official Honda/Acura EV app:

```
1. Register Client       → identity.services.honda.com  → client_reg_key
2. Login (Generate Token) → identity.services.honda.com  → access_token
3. Get Vehicle List      → wsc.hondaweb.com              → VIN, vehicle info
4. Get CIG Token         → wsc.hondaweb.com              → JWT + signature
5. Connect MQTT/WSS      → AWS IoT (us-east-2)           → WebSocket connection
6. Subscribe             → $aws/things/thing_{VIN}/shadow/name/+/update
7. Request Dashboard     → wsc.hondaweb.com              → triggers async response
8. Receive Data          → via MQTT message               → battery, range, tires, etc.
```

Vehicle data is delivered asynchronously — the REST API triggers a request to the vehicle, and the response arrives over MQTT when the vehicle responds. The gateway then publishes the data to your MQTT broker with Home Assistant discovery configs.

## Technical Notes

- The vehicle must have cellular connectivity to respond to dashboard requests.
- Climate preconditioning auto-turns off after 60 minutes (vehicle limitation); the switch turns itself off then too.
- The BEV3 telematics platform is used by Acura ZDX, Honda Prologue, and similar GM-platform vehicles.
- Access tokens are long-lived (~180 days) but the CIG JWT expires in ~30 minutes.
- Requires Node.js 18+.

## Security Notice

This application requires your Honda/Acura account credentials. Keep them secure and never commit them to version control. Use environment variables or the Home Assistant add-on configuration. Note that Home Assistant stores add-on options unencrypted on its disk (and in backups), so protect access to your Home Assistant system and backups.

## License

MIT — for personal/educational use. This is an unofficial client based on reverse engineering.
