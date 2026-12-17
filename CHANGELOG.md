# Changelog

## **3.1.7**
### Fixes
- Fixed `NaN` timestamps in `TextDataParser` and `BinaryDataParser` when the time field is nested under the root `DataRecord`

## **3.1.6**
### Additions
- Added OAuth client support (`OAuthClient.js`) with token refresh, bundler-agnostic (#42)
- Added H.265/HEVC video codec support (#47)
- Added 360 video view support (#57)
- Added external pop-up window video view support (#808)
- Added `GeoUtils` utility module (#16)
- Added Line of Bearing (LoB) layer for CesiumView with clamp-to-ground (#23)
- Added `getLatest` support for point markers after datasources connect (#12)
- Added `addImageOverlay()` to `LeafletView` for image overlays
- Added icon color property to CesiumView billboards (#24, #39)
- Added Cesium icon scale/offset configurability (#54)

### Fixes
- Fixed DataSynchronizer infinite loop on reconnection (#49)
- Fixed DataSynchronizer first-connection initialization and duplicate connect calls
- Fixed ConSys API initial request handling (#64)
- Fixed LoB layer jitter (#65)
- Fixed polyline layer clear error (#58)
- Fixed ellipse layer ID casing bug (#815)
- Fixed replay start when datasource is empty (#60)
- Fixed time sync to send data to the correct topic via DataSynchronizer
- Removed `fetchLatestTimestamp` from ConSys/SweApi for real-time streams
- Fixed MQTT connector missing query string
- Fixed per-instance reconnection interval (was module-level) for datasources
- Fixed time validation check before setting time on datastream subscribe
- Fixed PolylineLayer `isDefined` check for `getLocations`

### Changes
- Upgraded web workers to be compatible with Webpack 5 and Vite (#832)
- Updated showcase examples for Webpack 5 compatibility (#832)
- Added CI/CD pipeline for GitHub Pages deployment of showcase examples (#834, #854)
- DataSynchronizer marked as DEPRECATED pending redesign
- Updated H.264 parser and worker fixes (#38)
- Updated CesiumView, LeafletView, and MapView alignment with viewer PR conventions (#51, #55, #62, #66)
- Updated imports and exports cleanup (#53)
- Bumped security dependency `prismjs` to 1.30.0 (#782)

## **3.1.5**
### Fixes
Add forgotten offset parameter to `DataStream`'s `searchObservations()` method

## **3.1.4**
### Fixes
Allow specification of page offset in collection requests.

## **3.1.3**
### Fixes
Fixed DataStream stream connector using MQTT `shared` property.

## **3.1.2**
### Fixes
- Uncomment `obsFormat` in `parseDataBlock()` which broke live data streams.

## **3.1.1**
### Fixes
- Add headers to collection requests made using the Connected Systems API. This fixes authentication issues when collection requests are made.
- Fixed command and command status collection parsing.
- Corrected `ObservationFilter` to use accurate default query parameters according to OGC API - Connected Systems specification.
### Additions
- Added Jest for unit testing.
- Added control stream and data stream collection tests.

## **3.1.0**
### Changes
Added `addImageOverlay()` method to `LeafletView` for adding image overlay onto Leaflet map.

## **3.0.0**
### Changes
Refactored SWE API code to use naming conventions, query parameters, and correct paths of newer OGC API - Connected Systems standard.
OGC API - Connected Systems is the newest, OGC compliant version of the old Sensor Web Enablement (SWE) API.

## **2.1.0**

## **2.0.1**

## **1.0.0**
