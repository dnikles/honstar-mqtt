# Changelog

## [2.6.0] - 2026-12-09

Adopts improvements from other forks of the original project.

### Added
- Start Charging button: sends the official app's "Start Charge" request, which also sets the charge mode to Charge Now (from jc22zhao's fork)
- Refresh Now button to poll the vehicle on demand (from tusc's fork)
- Last Updated sensor showing when the vehicle's data is from (from tusc's fork)
- Discovery is re-sent when Home Assistant restarts (its `homeassistant/status` birth message) or the broker connection comes back (from tusc's fork)
- Device classes on range, odometer (distance), tire pressures (pressure), and climate temperature, so Home Assistant can convert units (from tusc's fork)

### Changed
- The VIN is masked in all log output (e.g. `VIN…0812`), so logs are safer to share (from tusc's fork)

### Fixed
- Estimated Charge Completion is cleared with `None` instead of an empty payload, which Home Assistant rejected (from tusc's fork)
- A failed climate command no longer turns the switch back on if the 60-minute auto-off fired while it was running (from avtechtimm's fork)

## [2.5.0] - 2026-12-07

### Added
- Target Charge Level attributes `applies_to` (Home/Away), `home_target`, and `away_target`. With location-based charging the vehicle keeps separate home and away targets, reports only the one for where it is, and a set command changes only that one. Known values are kept across restarts

### Changed
- A newly set target is no longer shown in place of the reported one after the car moves between home and away, since a different target then applies

## [2.4.2] - 2026-12-07

### Fixed
- Climate switch turned back on after its 60-minute session ended, because Honda keeps reporting "ON" for a while afterwards. An "ON" whose start time is more than 60 minutes old is now treated as off
- Climate started from the Honda app now turns the switch off when its 60-minute session ends, counted from the real start time

## [2.4.1] - 2026-12-04

### Removed
- Charger Power Level sensor. It reflects an in-car setting, not the charging current limit set on the charger, so it was misleading. Its entity is removed from Home Assistant automatically

## [2.4.0] - 2026-12-04

### Added
- Charger Power Level sensor (the vehicle's charging current limit setting)
- Charge Limited Reason sensor

### Removed
- Charging Voltage, Current, and Power sensors from 2.3.0. The vehicle does not report AC voltage or current, so they could only show 0. Their entities are removed from Home Assistant automatically

### Fixed
- Locate no longer retries when Honda refuses it under the once-per-10-minutes limit

## [2.3.1] - 2026-12-04

### Added
- Debug logging of the dashboard's data blocks and the raw contents of charging-related ones, to map charging voltage/current fields that differ between vehicles

## [2.3.0] - 2026-12-04

### Added
- Charging Voltage, Charging Current, and Charging Power sensors from the AC supply values the car reports
- Charge Mode and Battery Preconditioning sensors (data was already received but not published)
- Climate switch now syncs with Honda's climate status each poll, so climate started from the Honda app (or ending on its own) is reflected. Commands sent in the last 5 minutes are not overridden

## [2.2.1] - 2026-12-04

### Removed
- Stale SOC estimation and the `estimate_soc` option. It compared reported SOC against range / projected range, two numbers the car calculates differently, so it could overwrite a correct SOC (e.g. showing 102% after charging to 80%). The SOC the vehicle reports is now always published as-is

## [2.2.0] - 2026-12-04

### Added
- Flash Lights, Honk Horn, and Stop Horn & Lights buttons (require PIN)

## [2.1.1] - 2026-12-04

### Fixed
- Exit with a clear message when `mqtt_url` is left on auto and no MQTT broker add-on is available, instead of connecting to a blank address; the message explains how to recover
- MQTT broker connection errors now show the actual reason instead of an empty message
- Service finish script called `s6-test`, which no longer exists in s6-overlay v3, so a crash did not stop the container

### Changed
- An external MQTT broker no longer requires the Mosquitto add-on (`mqtt:want` instead of `mqtt:need`)

## [2.1.0] - 2026-12-04

First release of the community fork.

### Added
- `estimate_soc` / `ESTIMATE_SOC` option. Stale SOC correction is now opt-in (off by default)
- MQTT last-will message: entities go unavailable if the gateway exits uncleanly
- Climate temperature setting is remembered across restarts

### Changed
- Home Assistant add-on builds from source; no prebuilt images needed
- Door lock entity no longer forces an icon, so HA shows its locked/unlocked icons
- All Honda API calls share one request helper with a 30s timeout

### Fixed
- A hung Honda API request could stall polling permanently
- Command retries after re-authentication used the expired access token
- Standalone Docker startup checked `PASSWORD` instead of `HWS_PASSWORD` and always exited
- README Docker Compose example used the wrong variable names

## [2.0.0] - 2026-05-06

### Added
- Add stop charging

## [1.7.4] - 2026-04-23

### Fixed
- Fix crash on API failures

## [1.7.3] - 2026-04-17

### Changed
- Use cumulative average for all charge rate inputs

## [1.7.2] - 2026-04-16

### Added
- Add range based charging rate estimation

## [1.7.1] - 2026-04-14

### Changed
- Poll on fixed interval at random offset

## [1.7.0] - 2026-04-13

### Changed
- Use combined average charge rate estimator
- Replace common headers with single function
- Implement new dashboard

## [1.6.4] - 2026-04-09

### Changed
- Rewrite async API/MQTT request handler

## [1.6.3] - 2026-04-08

### Fixed
- Fix calculated SOC rounding

## [1.6.2] - 2026-04-08

### Changed
- Publish calcualted SOC in dashboard when using fallback
- Improve tire pressure console output formatting

## [1.6.1] - 2026-04-08

### Changed
- Allow parallel commands
- Subscribe to MQTT topic with single wildcard

### Fixed
- Fix crash when all dashboard requests fail

## [1.6.0] - 2026-04-08

### Changed
- Use common AWS MQTT connection for all commands

## [1.5.9] - 2026-04-07

### Changed
- Timezone detection fixes

## [1.5.8] - 2026-04-07

### Changed
- Fallback to calculated value when stale SOC data is detected

## [1.5.7] - 2026-04-07

### Changed
- Detect timezone via vehicle location
- Updated logos

## [1.5.6] - 2026-04-05

### Changed
- New charge rate estimator
- More robust recovery from API failures
- Update README.md

## [1.5.5] - 2026-04-04

### Changed
- More charge rate estimate tweaks
- Retry location updates on next poll if API fails

## [1.5.4] - 2026-04-03

### Fixed
- Fix polling loop hang...again!

## [1.5.3] - 2026-04-03

### Changed
- Use timeout on HTTP requests

## [1.5.2] - 2026-04-03

### Added
- Add version to log banner

### Fixed
- Fix location not updating on odometer change

## [1.5.1] - 2026-04-03

### Changed
- Trigger location update on odometer change



## [1.5.0] - 2026-04-02

### Changed
- Implement location device tracker entity

## [1.4.9] - 2026-04-02

### Changed
- More estimated charge rate tweaks

## [1.4.8] - 2026-04-01

### Changed
- Charge rate estimation tweaks
- Lock/Unlock to Unknown after 2 minutes

## [1.4.7] - 2026-03-29

### Changed
- Improve charge rate estimate

## [1.4.1-1.4.6] - 2026-03-29

### Fixed
- Fix PIN not working
- Fix charge rate estimate

### Added
- Add charge completion and estimated  kW
- Add locking./unlocking state

### Changed
- Use MQTT Device Tracker for location
- Rmoved EV prefix from charging and battery entities

## [1.4.0] - 2026-03-29

### Added
- Add lock/unlock/locate
- Add logo

### Changed
- Fox image cleanup action


## [1.3.1] - 2026-03-24

### Fixed
- Fixed incorrect environment variables
- Updated Docker actions to new versions

## [1.3.0] - 2026-03-24

### Changed
- Rebranded project to honstar-mqtt
- Updated icons/logos
- Updated release scripts and repository configuration

## [1.2.3-1.2.6] - 2026-02-12

### Fixed
- Fixed various rounding/precision issues

### Changed
- Minor tweaks and cleanups
- Updated README

## [1.2.2] - 2026-02-12

### Fixed
- Fixed target charge level race condition

### Changed
- Improved charge target/climate command queue functions

## [1.2.1] - 2026-02-12

### Fixed
- Updated climate switch state immediately on command

### Changed
- Reduced tire pressure display precision to single decimal

## [1.2.0] - 2026-02-11

### Added
- Added support for climate start/stop
- Added support for client preconditioning on/off

## [1.1.2] - 2026-02-11

### Changed
- Improved set target charge level failure handling

## [1.1.1] - 2026-02-11

### Changed
- Poll for target charge level multiple times after set command
- Branding updates

## [1.1.0] - 2026-02-11

### Changed
- Refactored codebase into modules
- Optimized set command handling

## [1.0.1] - 2026-02-10

### Fixed
- Fixed Docker build

## [1.0.0] - 2026-02-10

### Added
- Initial release
- MQTT connection support
- MQTT auto-discovery for Home Assistant
- Docker and Home Assistant add-on support
- Target charge level control
