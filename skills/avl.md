---
name: avl
type: mcp-tool-collection
version: 1.0.0
description: Track apparatus Automatic Vehicle Location (AVL) data to analyze unit movement, detect when units began responding, and replay unit routes during emergency incidents.
author: Franklin Public Safety
tags:
  - avl
  - gps-tracking
  - apparatus-movement
  - vehicle-location
  - operational-analytics
tools:
  - avl_unit_movement_start
  - avl_unit_track
  - avl_incident_track
  - avl_incident_response_time
  - avl_query
  - render_breadcrumb_report
  - list_units
  - list_units_by_type
---

# AVL Operations Skill

## Overview

This skill provides access to Franklin PD's Automatic Vehicle Location (AVL) dataset — GPS breadcrumbs emitted by apparatus approximately every 10 seconds while units are active. Use these tools to track unit movement, determine when units began responding, analyze response routes, and support operational decision-making.

## Data Source

**Views:** `vw_AVL_FFD` (Franklin Fire Department) and `vw_AVL_FPD` (Franklin Police Department) on COFDBV06/GISAVL database

**Coverage:** Multi-year apparatus GPS tracking including:
- Breadcrumb timestamps (~10-second pings)
- Unit position (latitude/longitude)
- Speed and heading data
- Location descriptions
- Agency and jurisdiction assignments
- Links to CAD incidents via `[Incident Number]`

**13 columns** including Date / Time, Vehicle Name, Speed, Heading, Location, Coordinates, Agency, Jurisdiction, Incident Number, Incident ID, Radio Name, Radio Code, and more.

**Incident-specific views** (`vw_AVL_FFD_Incident` and `vw_AVL_FPD_Incident`) include the same 13 columns, with `Incident Number` as a varchar (10-digit format, e.g., "2605128269") and `Incident ID` as an int row identity. These views are useful for filtering and aggregating data by a specific incident.

## Available Tools

### 1. `avl_unit_movement_start`
Determine when each apparatus began moving (transitioned from Speed=0 to Speed>0) in response to a specific incident.

**Use cases:**
- "At what time did FK174 leave the station for incident 2871690?"
- "When did units begin moving on this call?"
- "Show the departure time for all responding units"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `incidentId` (required): Incident ID (numeric, or string like "2871690-FK" — suffix is stripped automatically)
- `unit` (optional): Filter to a specific unit with fuzzy matching (e.g., "ladder 5", "engine 2", "FK174", "L5FK")

**Output:** One row per unit showing first movement timestamp, speed, heading, location, and coordinates

**Example query result:**
```
unit | first_movement_time     | Speed | Heading | Location
-----|-------------------------|-------|---------|------------------
FK174| 2026-06-02T21:18:01.103Z| 10    | 94      | BOYD MILL AVE\...
```

---

### 2. `avl_unit_track`
Retrieve the complete breadcrumb trail (all GPS pings) for one or more units on an incident, sorted chronologically.

**Use cases:**
- "Show me the route FK174 took responding to incident 2871690"
- "Replay the movement of all units on this call"
- "What was the path from station to scene?"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `incidentId` (required): Incident ID (numeric, or string like "2871690-FK")
- `unit` (optional): Filter to a specific unit with fuzzy matching (e.g., "ladder 5", "engine 2", "FK174"). Omit to show all units.
- `limit` (optional): Maximum number of breadcrumb records to return (default: 500, max: 5000)

**Output:** All AVL rows for the incident in time order — timestamp, unit, speed, heading, location, lat/lon, agency, jurisdiction

---

### 3. `avl_incident_track`
Retrieve the complete breadcrumb trail for one or more units on a specific incident using the incident-aware views. Similar to `avl_unit_track`, but optimized for the incident views which link apparatus directly to incidents via incident number.

**Use cases:**
- "Show the route of all fire units on incident 2605128269"
- "Get all breadcrumbs for police units responding to this incident"
- "Analyze unit movements for this specific call"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `incidentNumber` (required): Incident Number in varchar format (e.g., "2605128269" — do not parse as integer)
- `unit` (optional): Filter to a specific unit with fuzzy matching (e.g., "ladder 5", "engine 2", "FK174"). Omit to show all units.
- `limit` (optional): Maximum number of breadcrumb records to return (default: 500, max: 5000)

**Output:** All AVL rows for the incident in time order — timestamp, unit, incident number, incident ID, speed, heading, location, lat/lon, agency, jurisdiction

---

### 4. `avl_incident_response_time`
Calculate response time metrics for each unit on a specific incident using AVL data. Computes first breadcrumb, first movement, last breadcrumb (on-scene proxy), peak speed, and elapsed times.

**Use cases:**
- "What were the response times for units on incident 2605128269?"
- "Show first movement (departure) and last breadcrumb (arrival) for each unit"
- "Which units took the longest to begin moving (dispatch lag)?"
- "Show per-unit response metrics for this incident"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `incidentNumber` (required): Incident Number in varchar format (e.g., "2605128269")
- `unit` (optional): Filter to a specific vehicle name — **exact match only** (unlike `avl_unit_track`/`avl_incident_track`/`avl_unit_movement_start`, this tool does not fuzzy-match). Use `list_units` to get the exact call sign first if unsure.

**Output:** One row per unit showing:
- `first_breadcrumb` — earliest timestamp (tracking started / dispatch proxy)
- `first_movement` — earliest timestamp where Speed > 0 (departure / enroute proxy)
- `last_breadcrumb` — latest timestamp (on-scene proxy)
- `peak_speed_mph` — maximum speed recorded
- `total_breadcrumbs` — count of GPS pings for the unit
- `elapsed_tracking_sec` — seconds from first to last breadcrumb (total response duration)
- `time_to_move_sec` — seconds from first breadcrumb to first movement (dispatch lag / reaction time)

**Example result:**
```
unit | first_breadcrumb            | first_movement              | last_breadcrumb             | peak_speed_mph | time_to_move_sec
-----|-----------------------------|-----------------------------|-----------------------------|-----------|-----------------
FK174| 2026-05-30T15:17:08.000Z    | 2026-05-30T15:18:01.000Z    | 2026-05-30T15:22:45.000Z    | 45        | 53
E2FK | 2026-05-30T15:17:14.000Z    | 2026-05-30T15:17:55.000Z    | 2026-05-30T15:23:10.000Z    | 38        | 41
```

**Interpretation:**
- `time_to_move_sec` ≈ dispatch lag (time from first tracking to departure)
- `elapsed_tracking_sec` ≈ total response duration
- `last_breadcrumb - first_movement` ≈ time on route / en route

---

### 5. `avl_query`
Execute custom SQL SELECT queries for ad-hoc analysis. Specify the jurisdiction to query the appropriate view.

**Use cases:**
- "How many Franklin FD apparatus were on incident 2871690 at 21:18?"
- "Show the average speed of police units on this call"
- "Which fire units traveled the fastest?"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `sql` (required): SELECT query using `{{VIEW}}` placeholder for the view name (SELECT-only; no INSERT/UPDATE/DELETE)
- `limit` (optional): Max rows to return (default: 500, max: 10000)

**Note:** Use `{{VIEW}}` as a placeholder in your SQL; it will be replaced with `vw_AVL_FFD` or `vw_AVL_FPD` based on jurisdiction.

**Incident views:** To query the incident-aware views, set `useIncidentView: true` in the request. This will substitute `{{VIEW}}` with `vw_AVL_FFD_Incident` or `vw_AVL_FPD_Incident`, which include `Incident Number` (varchar) and `Incident ID` (int) columns.

---

### 6. `list_units`
List all distinct unit/vehicle names available in AVL data for a jurisdiction, grouped by inferred type (Engine, Truck, Ladder, Rescue, etc.). Use this to confirm exact call signs before filtering, or when fuzzy matching doesn't find what you expect.

**Use cases:**
- "What units exist for Franklin FD?"
- "Confirm the exact unit ID before filtering"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)

**Output:** Units grouped by type (inferred from the first letter of the call sign — E=Engine, T=Truck, L=Ladder, R=Rescue, M=Medic/Medical, A=Ambulance, C=Chief, B=Brush, W=Water, S=Support, otherwise "Other"). Cached server-side and refreshed every 6 hours, independently per jurisdiction.

---

### 7. `list_units_by_type`
List units for a jurisdiction filtered to a single inferred type (Engine, Truck, Ladder, etc.).

**Use cases:**
- "What ladder trucks does Franklin FD have?"
- "List all engines for FKPD"

**Parameters:**
- `jurisdiction` (required): "Franklin FD" (fire department) or "FKPD" (police department)
- `type` (optional): Filter to a specific type (e.g., "Engine", "Ladder"). Omit to see all types.

**Output:** Units for the requested type(s), same type inference as `list_units`.

---

### 8. `render_breadcrumb_report`
Generate and publish a professional HTML report combining AVL breadcrumb data with CAD and NERIS incident information. The tool renders a responsive single-page HTML document using the Franklin FD breadcrumb report template, automatically saves it to a public server, and returns a shareable URL. Reports are automatically deleted after 7 days.

**Use cases:**
- "Create a breadcrumb report for incident 2871690 combining AVL, CAD, and NERIS data"
- "Generate a timeline visualization of unit responses and share with the team"
- "Build an incident report to send to stakeholders via a public link"

**Parameters:**
- `incidentNumber` (required): CAD incident number (e.g., "2871690")
- `incidentType` (required): Incident type classification (e.g., "Structure Fire · Cooking/Appliance")
- `incidentAddress` (required): Street address where incident occurred
- `incidentDate` (required): Date of incident (e.g., "Jun 1, 2026")
- `statUnits` (required): Total number of units dispatched
- `statOnscene` (required): Count of units on-scene. Tool auto-converts: integer count (e.g., "3"), comma-separated unit list (e.g., "D6FK, E41FK, L3FK"), or single unit (e.g., "D6FK" → treated as 1)
- `statFirstArrival` (required): Time to first unit arrival in MM:SS format
- `statDuration` (required): Total incident duration in MM:SS format
- `timelineEvents` (required): JSON array of timeline events (see format below)
- `totalBreadcrumbs` (required): Count of AVL breadcrumb records
- `totalApparatus` (required): Count of unique apparatus that responded
- **NERIS fields (optional)** — if `nerisIncidentNumber` is omitted or empty, a simplified template without the NERIS section is used. Include all NERIS fields if data is available:
  - **Looking up the NERIS record for a specific incident:** CAD and NERIS have no shared incident number, so find the match by time/place proximity, not by ID. Call `neris_list_incidents` with `onsetDateMin`/`onsetDateMax` set to a tight window around the CAD incident's `First Unit Assigned Time` (same day, ±5 minutes is plenty), then confirm by overlapping address/units. Do **not** require an exact-timestamp match — CAD and NERIS clocks round independently by a few seconds. The point of the NERIS section is to let a human visually compare NERIS-reported timestamps against the AVL/CAD timeline, so once you've found the right incident by proximity, populate the NERIS fields from it unconditionally — never leave the section empty just because there's no exact match. Only omit NERIS fields if no NERIS incident exists at all for that date/unit/address (e.g. too recent — NERIS records are typically created hours to days after dispatch).
  - `nerisIncidentNumber`: NERIS/ESO incident number (e.g., "26-0004966") — presence determines template selection
  - `nerisStatus`: NERIS submission status (e.g., "Locked · Submitted")
  - `nerisOnsetTime`: NERIS onset timestamp (HH:MM:SS)
  - `nerisTypeFriendly`: Human-readable NERIS incident type
  - `nerisUnits`: Comma-separated list of units from NERIS
  - `nerisDispatchCode`, `nerisDispatched`, `nerisTurnout`, `nerisEnroute`, `nerisTravel`, `nerisOnscene`, `nerisOnsceneDur`, `nerisResponse`, `nerisCleared`: Timing and detail fields
  - `nerisCallArrival`: **Not** a unit-arrival metric and not redundant with "On Scene" — it's the clock time (HH:MM:SS) the 911 call reached dispatch, i.e. `incidentTimes.dispatchCallArrival` from `neris_get_incident`. Pull it straight from that field rather than computing anything.
- Optional incident fields: `badge`, `unitId`

**Timeline Event Format:**
Each event in the `timelineEvents` JSON array should follow this structure:
```json
{
  "time": "HH:MM:SS",
  "type": "dot-cad|dot-avl|dot-neris",
  "title": "Event title text",
  "desc": "Descriptive details",
  "section": "Dispatch|Units rolling|On scene|Released / staged|Incident closed",
  "isSmall": false,
  "isDim": false
}
```

**Dot types (colored by data origin):**
- `dot-cad` — Blue; all CAD-sourced events (dispatched, en route, on scene, staged, patient contact, available, closed)
- `dot-avl` — Green; all AVL-sourced events (breadcrumb waypoints, first movement, peak speed)
- `dot-neris` — Purple; NERIS RMS events (onset recorded, classification)

**NERIS breadcrumb events (every available timestamp, not just onset/dispatch/enroute/onscene/cleared):**
The NERIS summary grid at the top of the report only has 8 fixed cells (Dispatched/En Route/On Scene/Cleared + Turnout/Travel/Response/On Scene Dur.) — leave that as-is. But the **timeline itself has no such limit**: every `.event` row is rendered generically from `timelineEvents`, so add a `dot-neris` breadcrumb for **every populated timestamp** `neris_get_incident` returns, not just the handful in the summary grid. Pull from two places on the NERIS incident record:
- **Per unit**, from `resources.units[]` (match `unitId.name` to the CAD Radio Name) — include whichever of these are non-null: `dispatch`, `enroute`, `onScene`, `staged`, `cancelledEnroute`, `atPatient`, `enrouteToHospital`, `arrivedAtHospital`, `agencyTransferOfCare`, `facilityTransferOfCare`, `clearedHospital`, `clearedScene`. Label each event `NERIS · [UNIT_ID] <Event>` (e.g. `NERIS · E2FK Staged`, `NERIS · E2FK Patient Contact`, `NERIS · E2FK Cancelled En Route`).
- **Incident-level**, from `incidentTimes` — include whichever are non-null: `dispatchCallCreation`, `dispatchCallAnswering`, `dispatchCallArrival`, `commandEstablished`, `sizeupComplete`, `primarySearchBegan`, `primarySearchComplete`, `waterOnFire`, `fireUnderControl`, `fireKnockedDown`, `suppressionEffortsComplete`, `extricationComplete`, `clear`. Label each `NERIS · <Event>` (e.g. `NERIS · Command Established`, `NERIS · Water On Fire`).

Most of these fields will be null for routine EMS/non-fire calls (hospital-transport and fireground-progression fields only populate when applicable) — only emit an event for fields that are actually present; don't fabricate placeholders for null ones.

**Output:** Generates and publishes HTML document to a public server. Returns a shareable HTTPS URL (e.g., `https://mcp.franklintn.gov/cad-reports/breadcrumb-2871690-1720627200000.html`) that can be accessed by anyone without authentication. The filename includes a timestamp so re-running the tool for the same incident always produces a new URL rather than overwriting a previous report (report URLs are cached as immutable for 7 days, so two different reports must never share one).

⚠️ **Important:** The report is NOT displayed in this chat. Instead, **click the returned URL** to open the report in your browser. Reports are single-page responsive HTML that display in any browser. Report is automatically deleted 7 days after generation.

Share the URL with team members, stakeholders, or anyone else who needs to view the report—no authentication required.

**Example:**
```json
{
  "incidentNumber": "2871690",
  "incidentType": "Structure Fire · Cooking/Appliance",
  "incidentAddress": "1229 Limerick Ln, Franklin TN",
  "incidentDate": "Jun 2, 2026",
  "statUnits": "7",
  "statOnscene": "4",
  "statFirstArrival": "3:42",
  "statDuration": "28:15",
  "nerisIncidentNumber": "26-0004966",
  "nerisStatus": "Locked · Submitted",
  "nerisOnsetTime": "21:18:01",
  "nerisTypeFriendly": "Confined Cooking/Appliance Fire",
  "nerisUnits": "C5FK, L5FK, R5FK, E5FK, LT5",
  "timelineEvents": "[{\"time\": \"21:18:01\", \"type\": \"dot-cad\", \"section\": \"Dispatch\", \"title\": \"Call received\", \"desc\": \"9-1-1 dispatch initiated\"}, ...]",
  "totalBreadcrumbs": "847",
  "totalApparatus": "7",
  "outputFile": "/tmp/breadcrumb_2871690.html"
}
```

---

## Key Concepts

### Speed and Movement

The `Speed` column represents velocity in mph:
- **0 = stationary** (unit at station, stopped, or idle)
- **Positive = moving** (en route, traveling)

A speed transition from 0 to positive indicates the apparatus began moving (departed station, left a stop). Use `avl_unit_movement_start` to find this exact moment.

**Example speed sequence:**
```
21:17:08 — Speed: 0   (stationary at station)
21:17:19 — Speed: 0   (stationary at station)
21:17:29 — Speed: 0   (stationary at station)
21:18:01 — Speed: 10  ← First movement (DEPARTURE)
21:18:11 — Speed: 9   (en route, slowing for turn)
21:18:21 — Speed: 15  (accelerating)
```

### Unit Identification

Apparatus are identified by the `[Vehicle Name]` column (e.g., "FK174", "L5FK"). This matches the radio identifier used in dispatch communications and CAD records.

**Fuzzy matching on `unit`:** `avl_unit_track`, `avl_incident_track`, and `avl_unit_movement_start` fuzzy-match the `unit` parameter against known call signs for the given jurisdiction — e.g. "ladder 5" or "engine 2" resolve to "L5FK"/"E2FK". The result header shows the match and confidence score (e.g. `Unit Fuzzy Match: "ladder 5" → "L5FK" (confidence: 82%)`). Only the single best-scoring unit is used (not every unit above the threshold), since call signs are distinct apparatus, not subcategories of one concept. `avl_incident_response_time` does **not** fuzzy-match `unit` — pass an exact call sign there, or confirm it with `list_units` first.

### Linking to CAD

The `[Incident Number]` column in AVL is populated when a unit is assigned to a CAD call. This column directly corresponds to the CAD Incident Number and enables joining AVL breadcrumbs to CAD incident data. When the unit is not assigned to a call, `[Incident Number]` is NULL.

**For CAD joining:**
- AVL `[Incident Number]` is int (e.g., 2871690)
- CAD `Incident Number` is varchar (e.g., "2871690")
- Cast or parse as needed: `CAST(avl.[Incident Number] AS VARCHAR)` or parse CAD to int

### Timestamps

All timestamps in AVL are in **local time (US/Central)**, with no timezone offset applied. Breadcrumbs fire approximately every 10 seconds while the unit is active.

---

## Example Workflows

### When Did Unit Leave Station?

```
Tool: avl_unit_movement_start
Parameters: incidentId="2871690", unit="FK174"
Expected result: first_movement_time = 2026-06-02T21:18:01, Speed=10
Interpretation: FK174 departed station at 21:18:01 UTC (local time)
```

### Replay Full Route

```
Tool: avl_unit_track
Parameters: incidentId="2871690", unit="FK174"
Result: 50+ breadcrumbs from 21:17:08 (station) through 21:22:45 (arrival)
Interpretation: Visualize the unit's path from station to scene; identify route taken, time spent traveling
```

### Units on Scene at Specific Time

```
Tool: avl_query
SQL: SELECT DISTINCT [Vehicle Name], Location, Speed FROM vw_AVL_All WHERE [Incident Number] = 2871690 AND [Date Time] BETWEEN '2026-06-02T21:22:00' AND '2026-06-02T21:23:00'
Result: Units present at scene during that minute
Interpretation: Identify which apparatus were on scene at a given time
```

### Compare Unit Speeds

```
Tool: avl_query
SQL: SELECT [Vehicle Name], AVG(Speed) AS avg_speed, MAX(Speed) AS max_speed FROM vw_AVL_All WHERE [Incident Number] = 2871690 AND Speed > 0 GROUP BY [Vehicle Name] ORDER BY avg_speed DESC
Result: Average and peak speeds for each unit
Interpretation: Identify which units traveled fastest; assess response patterns
```

---

## Context for Claude

When analyzing AVL data:

1. **Always specify incident ID** — AVL data spans years; constrain queries to specific incidents
2. **Use `avl_unit_movement_start` for response timing** — First movement (Speed 0→positive) directly indicates when units left station
3. **Use `avl_unit_track` or `avl_incident_track` for route analysis** — Full breadcrumb trail enables visualization and bottleneck identification; choose incident-aware tools when working with specific incidents
4. **Use `avl_incident_response_time` for response metrics** — Compute per-unit dispatch lag, first movement, and arrival times
5. **Use `avl_query` for custom analysis** — When a pre-built tool doesn't fit, write a targeted SELECT; add `useIncidentView: true` to query incident views
6. **Speed values are mph** — Interpret 0 as stationary, positive values as actual velocity
7. **Vehicle Name is canonical unit ID** — Use for filtering and identification
8. **Breadcrumbs fire ~every 10 seconds** — Expect 6 pings per minute for active units
9. **Timestamps are local time** — No UTC offset; times are US/Central
10. **No write access** — All tools are SELECT-only; AVL data is read-only for analysis
11. **Two incident number formats** — Base views use int; incident views use varchar (10-digit) — do not parse as integer in incident view tools
12. **Link to CAD via incident number** — Join AVL `[Incident Number]` to CAD `Incident Number` when correlating systems
13. **Use CAD activity log for dispatch events** — When building breadcrumb reports, use CAD skill's `cad_incident_activity_log` to get status change timeline (Disp, Enrt, On Scene); merge with AVL breadcrumbs for complete event sequence
14. **Breadcrumb reports are published, not displayed** — `render_breadcrumb_report` returns a public HTTPS URL; reports do NOT appear in this chat. Tell the user to click the returned link to view the report in their browser
15. **`unit` is fuzzy-matched on most tools, but not all** — `avl_unit_track`, `avl_incident_track`, and `avl_unit_movement_start` fuzzy-match `unit` (e.g. "ladder 5" → "L5FK"); `avl_incident_response_time` requires an exact call sign. If unsure of a unit's exact ID, or a fuzzy match seems wrong, call `list_units` or `list_units_by_type` to confirm valid values for that jurisdiction.

---

## Typical Workflows

### Response Time Analysis

1. Run `avl_unit_movement_start` to find when each unit began moving
2. Compare against CAD `First Unit Assigned Time` to measure delay (assignment → departure)
3. Identify units with long delays and investigate causes

### Route Optimization

1. Run `avl_unit_track` on a high-frequency incident type
2. Analyze routes taken by different units
3. Identify longer/shorter paths; recommend optimal station positioning

### Unit Performance Profiling

1. Run `avl_query` to aggregate speed data by unit across multiple incidents
2. Compare average response speeds, acceleration patterns
3. Identify units with performance outliers (too slow/too fast)

### Incident Reconstruction

1. Run `avl_unit_track` for all units on an incident
2. Build minute-by-minute timeline of unit positions and movements
3. Support after-action review and training

### Building Complete Breadcrumb Reports (AVL + CAD + NERIS Timeline)

**⚠️ MANDATORY — read before calling `render_breadcrumb_report`:** Every `timelineEvents` entry must come from an actual tool call's returned data — `cad_incident_activity_log`, `avl_incident_track`, or `neris_get_incident`. Never invent, paraphrase, or narrate events from general knowledge of how a response "typically" goes (no "Unit Alerted," "Extrication Underway," "Operations Complete" unless those are literally what a tool returned). If you haven't called all three tools for this incident, you are not ready to call `render_breadcrumb_report`.

1. Start with an incident number (e.g., from CAD search results)
2. **Required:** Call `cad_incident_activity_log` to get all dispatch events (Disp, Enrt, On Scene, etc.) — CAD data always exists for a dispatched incident, there is no valid reason to skip this.
3. **Required:** Call `avl_incident_track` with the same incident number to get GPS breadcrumbs — AVL data always exists for a dispatched apparatus, there is no valid reason to skip this.
4. **Required — do not skip by default:** Look up the matching NERIS record. Call `neris_list_incidents` with `onsetDateMin`/`onsetDateMax` set to a tight window (±5 min, widen to ±10–15 min if nothing turns up) around the CAD incident's dispatch time, confirm by address/unit overlap (not an exact-timestamp join — CAD and NERIS clocks round independently), then call `neris_get_incident` for the full record. NERIS is the *only* one of the three sources that can legitimately be absent, and only for one reason: the incident is too recent — personnel haven't submitted/locked the NERIS report yet (typically hours to days after dispatch). For anything older than a day or two, a missing NERIS record is a red flag to double-check your lookup before concluding it doesn't exist. Most reports you build SHOULD have NERIS data — treat "no NERIS section" as the exception, not the default.
5. Merge all three datasets into a unified `timelineEvents` array:
   - Map CAD activity log entries to breadcrumb dot types (all CAD-origin events use `dot-cad`):
     - `Disp` → `dot-cad` (dispatched)
     - `Enrt` → `dot-cad` (en route)
     - `On Scene` → `dot-cad` (arrived on scene)
     - `Staged` → `dot-cad` (unit staged)
     - `Pt Contact` → `dot-cad` (patient contact)
     - `Available` → `dot-cad` with `isDim: true` (unit cleared)
   - Include AVL breadcrumb positions using `dot-avl` (optionally selected for key timestamps like first movement, arrival)
   - Include **every populated NERIS timestamp** found in step 4 as a `dot-neris` event (see "NERIS breadcrumb events" below for the full field list — dispatch/enroute/onScene/staged/atPatient/cancelledEnroute/clearedScene per unit, plus incident-level command/fireground timestamps). Do not stop at just onset — if NERIS data was found, its unit-level timestamps must appear in the timeline, not just the summary grid.
   - Sort combined array by `datetime` ascending
6. Call `render_breadcrumb_report` with the merged `timelineEvents` array and NERIS summary fields (if found)
7. **Before calling the tool, verify:** did you call all three tools? Does `timelineEvents` contain at least one `dot-neris` entry unless you confirmed no NERIS record exists yet? If either answer is no, go back — don't render an incomplete report.
8. **Result:** Complete narrative with CAD dispatch events, unit movement traces, and NERIS timestamps for side-by-side comparison

**Key:** The `Incident ID` returned by `cad_incident_activity_log` links directly to incident views used by AVL tools, enabling seamless integration.

---

## Column Reference

When using `avl_query`, these columns are available:

| Column | Type | Notes |
|--------|------|-------|
| `[Date / Time]` | datetime | **Use for time filtering** |
| `[Vehicle Name]` | varchar | **Use for unit filtering** — canonical unit identifier (e.g., "FK174", "L3FK") |
| `Speed` | smallint | Velocity in mph (0 = stationary, positive = moving) |
| `Heading` | varchar | Compass direction in degrees (e.g., "94", "357") |
| `Location` | varchar | Street intersection or landmark at time of ping |
| `Latitude` | float | GPS coordinate |
| `Longitude` | float | GPS coordinate |
| `[Incident Number]` | int | **Use for incident filtering and CAD joining** — present when unit is assigned to a call, NULL otherwise |
| `[Incident ID]` | int | Unique row identifier — available in base views and incident views |
| `[Radio Name]` | varchar | Radio identifier (e.g., "427FK", "L3FK") |
| `[Radio Code]` | varchar | Radio code designation |
| `Agency` | varchar | LAW, FIRE, EMA, etc. |
| `Jurisdiction` | varchar | FKPD, Franklin FD, Williamson Fire Rescue, etc. |

---

## Incident-Specific Views

**`vw_AVL_FFD_Incident` (Franklin FD) and `vw_AVL_FPD_Incident` (Franklin Police)**

These views pre-filter apparatus breadcrumbs by incident and include the same 13 columns as the base views, with an additional focus on incident number as a varchar:

| Column | Type | Notes |
|--------|------|-------|
| `[Incident ID]` | int | Row identity |
| `[Date / Time]` | datetime | Breadcrumb timestamp |
| `[Vehicle Name]` | varchar | Apparatus identifier (e.g., "FK174", "E2FK") |
| `[Incident Number]` | varchar | **10-digit format** (e.g., "2605128269") — different from base view's int |
| Speed, Heading, Location, Lat/Lon, Agency, Jurisdiction | — | Same as base views |

**Use incident views when:**
- Working with a specific incident and want pre-filtered breadcrumbs
- Building incident-level aggregations (response times, unit counts)
- Analyzing all apparatus responding to an incident at once

**Tools that use incident views:**
- `avl_incident_track` — breadcrumb replay by incident
- `avl_incident_response_time` — per-unit response metrics
- `avl_query` with `useIncidentView: true` — custom incident analysis

**Important:** Incident Number in these views is **varchar**, not int. Do not parse as integer. Pass the full string value (e.g., "2605128269") to tools.

---

## Notes

- AVL data is continuously recorded as long as units are assigned to incidents
- Breadcrumbs fire approximately every 10 seconds per active unit
- Speed values are mph; 0 = stationary, positive integers = actual velocity
- First movement = first record where Speed > 0 per unit (use `avl_unit_movement_start` for this)
- All timestamps are in local time (US/Central) — no timezone offset applied
- `[Incident Number]` is int; CAD `Incident Number` is varchar — cast as needed when joining
- Query results default to 500 rows; increase `limit` parameter as needed (max 5000 for `avl_unit_track`, max 10000 for `avl_query`)
- No write access — all tools are SELECT-only for analysis
