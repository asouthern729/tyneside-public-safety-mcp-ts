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
  - avl_query
  - render_breadcrumb_report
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

**12 columns** including Date / Time, Vehicle Name, Speed, Heading, Location, Coordinates, Agency, Jurisdiction, Incident Number, Radio Name, Radio Code, and more.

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
- `unit` (optional): Filter to a specific vehicle name (e.g., "FK174", "L5FK")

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
- `unit` (optional): Filter to a specific vehicle name (e.g., "FK174"). Omit to show all units.
- `limit` (optional): Maximum number of breadcrumb records to return (default: 500, max: 5000)

**Output:** All AVL rows for the incident in time order — timestamp, unit, speed, heading, location, lat/lon, agency, jurisdiction

---

### 3. `avl_query`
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

---

### 4. `render_breadcrumb_report`
Generate a professional HTML report combining AVL breadcrumb data with CAD and NERIS incident information. The tool renders a responsive single-page HTML document using the Franklin FD breadcrumb report template.

**Use cases:**
- "Create an HTML report for incident 2871690 combining AVL, CAD, and NERIS data"
- "Generate a timeline visualization of unit responses for this incident"
- "Populate the breadcrumb template with incident metadata"

**Parameters:**
- `incidentNumber` (required): CAD incident number (e.g., "2871690")
- `incidentType` (required): Incident type classification (e.g., "Structure Fire · Cooking/Appliance")
- `incidentAddress` (required): Street address where incident occurred
- `incidentDate` (required): Date of incident (e.g., "Jun 1, 2026")
- `nerisIncidentNumber` (required): NERIS/ESO incident number (e.g., "26-0004966")
- `nerisStatus` (required): NERIS submission status (e.g., "Locked · Submitted")
- `statUnits` (required): Total number of units dispatched
- `statOnscene` (required): Number of units confirmed on scene
- `statFirstArrival` (required): Time to first unit arrival in MM:SS format
- `statDuration` (required): Total incident duration in MM:SS format
- `nerisOnsetTime` (required): NERIS onset timestamp (HH:MM:SS)
- `nerisTypeFriendly` (required): Human-readable NERIS incident type
- `nerisUnits` (required): Comma-separated list of units from NERIS
- `timelineEvents` (required): JSON array of timeline events (see format below)
- `totalBreadcrumbs` (required): Count of AVL breadcrumb records
- `totalApparatus` (required): Count of unique apparatus that responded
- `outputFile` (optional): File path where rendered HTML should be saved (e.g., "/tmp/report_2871690.html")

**Timeline Event Format:**
Each event in the `timelineEvents` JSON array should follow this structure:
```json
{
  "time": "HH:MM:SS",
  "type": "dot-cad|dot-neris|dot-depart|dot-arrive|dot-staged|dot-ems",
  "title": "Event title text",
  "desc": "Descriptive details",
  "section": "Dispatch|Units rolling|On scene|Released / staged|Incident closed",
  "isSmall": false,
  "isDim": false
}
```

**Dot types:**
- `dot-cad` — Blue; CAD system events (call received, unit assigned, closed)
- `dot-neris` — Purple; NERIS RMS events (onset recorded, classification)
- `dot-depart` — Green; Apparatus departing station
- `dot-arrive` — Red; Units confirmed on scene
- `dot-staged` — Gray; Units released, staged, or turned around
- `dot-ems` — Amber; EMS units

**Output:** Renders HTML document (saves to disk if `outputFile` specified, or returns status). Output is a single-page responsive HTML file that can be opened in a browser and screenshotted for sharing.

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
3. **Use `avl_unit_track` for route analysis** — Full breadcrumb trail enables visualization and bottleneck identification
4. **Use `avl_query` for custom analysis** — When a pre-built tool doesn't fit, write a targeted SELECT
5. **Speed values are mph** — Interpret 0 as stationary, positive values as actual velocity
6. **Vehicle Name is canonical unit ID** — Use for filtering and identification
7. **Breadcrumbs fire ~every 10 seconds** — Expect 6 pings per minute for active units
8. **Timestamps are local time** — No UTC offset; times are US/Central
9. **No write access** — All tools are SELECT-only; AVL data is read-only for analysis
10. **Link to CAD via incident number** — Join AVL `[Incident Number]` to CAD `Incident Number` when correlating systems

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
| `[Radio Name]` | varchar | Radio identifier (e.g., "427FK", "L3FK") |
| `[Radio Code]` | varchar | Radio code designation |
| `Agency` | varchar | LAW, FIRE, EMA, etc. |
| `Jurisdiction` | varchar | FKPD, Franklin FD, Williamson Fire Rescue, etc. |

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
