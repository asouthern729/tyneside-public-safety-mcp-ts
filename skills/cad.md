---
name: cad
type: mcp-tool-collection
version: 2.0.0
description: Analyze Franklin PD 9-1-1 CAD (Computer Aided Dispatch) data to answer operational questions about call patterns, peak times, and incident types.
author: Franklin Public Safety
tags:
  - cad
  - dispatch
  - 911
  - emergency-response
  - operational-analytics
tools:
  - cad_call_volume
  - cad_calls_by_hour
  - cad_calls_by_day_of_week
  - cad_top_call_types
  - cad_incident_search
  - cad_query
  - list_incident_types
  - list_problem_types
  - list_jurisdictions
  - cad_neris_join
  - render_turnout_report
---

# CAD Operations Skill

## Overview

This skill provides access to Franklin PD's CAD (Computer Aided Dispatch) dataset. Use these tools to analyze dispatch patterns, identify peak hours, evaluate response trends, and support operational planning.

## Data Source

**Table:** `cad` (public schema, PostgreSQL database)

**24 columns**: `id`, `incident_number`, `response_date`, `agency`, `jurisdiction`, `incident_type`, `problem`, `location`, `address`, `city`, `zip`, `county`, `latitude`, `longitude`, `phone_pick_up_time`, `first_call_taking_keystroke_time`, `call_entered_queue_time`, `call_taking_complete_time`, `call_closed_time`, `first_unit_assigned_time`, `first_unit_enroute_time`, `first_unit_arrived_time`, `disposition`, `active_call`.

There is no separate per-unit status-change log (no "Disp"/"Enrt"/"On Scene"/"Staged" event stream) — `cad` only carries **incident-level** milestone timestamps (one dispatch time, one enroute time, one arrival time per incident, not one per responding unit). Use these milestones for timeline/report building instead.

## Available Tools

### 1. `cad_calls_by_hour`
Identify peak call volume hours to optimize staffing and resource allocation.

**Use cases:**
- "When is the busiest time of day for Franklin PD?"
- "What hours see the most calls?"
- "Show call volume by hour for the last 30 days"

**Parameters:**
- `jurisdiction` (optional): Filter by jurisdiction/department (e.g., "FRANKLIN PD", "Franklin FD")
- `startDate` (optional): Start date (YYYY-MM-DD)
- `endDate` (optional): End date (YYYY-MM-DD)

**Output:** Up to 24 rows (one per hour 0–23) with call counts

---

### 2. `cad_calls_by_day_of_week`
Analyze call distribution across days of the week for workforce planning and scheduling.

**Use cases:**
- "Which day of the week has the most calls?"
- "Do weekends differ from weekdays?"
- "Show call patterns by day of week"

**Parameters:**
- `jurisdiction` (optional): Filter by jurisdiction/department
- `startDate` (optional): Start date (YYYY-MM-DD)
- `endDate` (optional): End date (YYYY-MM-DD)

**Output:** Up to 7 rows with day name, day-of-week number (1=Sunday, 7=Saturday), and call count

---

### 3. `cad_call_volume`
Count total calls in a date range with optional breakdown by date and jurisdiction.

**Use cases:**
- "How many calls came in last month?"
- "Show calls per day for January"
- "Compare call volume between jurisdictions"

**Parameters:**
- `startDate` (required): Start date (YYYY-MM-DD)
- `endDate` (required): End date (YYYY-MM-DD)
- `jurisdiction` (optional): Filter by specific jurisdiction/department
- `groupByDate` (optional): Group by date (default: false, groups by jurisdiction only)

**Output:** Total count; if `groupByDate=true`, breakdown by date and jurisdiction

---

### 4. `cad_top_call_types`
Identify most frequent incident types to prioritize training and resources.

**Use cases:**
- "What are the most common call types?"
- "What calls do we handle most often?"
- "Show top 10 incident types for this quarter"

**Parameters:**
- `limit` (optional): Max call types to return (default: 20, max: 100)
- `jurisdiction` (optional): Filter by jurisdiction/department
- `startDate` (optional): Start date (YYYY-MM-DD)
- `endDate` (optional): End date (YYYY-MM-DD)

**Output:** Ranked list of incident types with call counts

---

### 5. `cad_incident_search`
Search and analyze incidents with a lightweight column set optimized for large result sets. Returns essential incident details without verbose raw timestamps, plus geographic coordinates for mapping and spatial analysis.

**Use cases:**
- "Give me an analysis of all MVC incidents within Franklin, TN city limits"
- "Show all fire calls in the last 30 days with response times"
- "List all violent crime incidents in June"
- "Find all incidents at a specific address"
- "Get recent structure fires" / "medical calls last 7 days" (casual phrasing, abbreviations, typos)

**Parameters:**
- `startDate` (optional): Start date (YYYY-MM-DD) — required unless `datePreset` is used
- `endDate` (optional): End date (YYYY-MM-DD) — required unless `datePreset` is used
- `datePreset` (optional): Quick date filter — `"last24h"`, `"last7d"`, or `"last30d"`. Takes precedence over `startDate`/`endDate` when provided.
- `incidentType` (optional): Fuzzy-matched against known incident types (e.g., "struct fire", "structer fire", "medical" all resolve to the correct DB value(s)). A generic term matching multiple DB values (e.g. "structure fire" → Structure Fire Commercial, Chimney, Residential) filters on **all** of them, not just the closest one — don't assume only the single "best" match applies. Falls back to a partial (case-insensitive) match if nothing scores above the 65% confidence threshold. Use `list_incident_types` to see valid values.
- `problem` (optional): Fuzzy-matched against known problem codes the same way as `incidentType` (all qualifying matches, same partial-match fallback). Use `list_problem_types` to see valid values.
- `jurisdiction` (optional): Fuzzy-matched against known jurisdictions (e.g., "Franklin Fire" → "Franklin FD"). Unlike `incidentType`/`problem`, only the single best-scoring match is used, since jurisdictions are distinct departments rather than subcategories of one concept — matching every value above the threshold could pull in an unrelated department (e.g. "Franklin Fire" partially resembles "FRANKLIN PD" too). Falls back to exact match if nothing scores above threshold. Use `list_jurisdictions` to see valid values.
- `agency` (optional): Filter by agency type ("FIRE" or "LAW")
- `disposition` (optional): Filter by disposition (partial match)
- `limit` (optional): Number of rows to return
  - **Default: 400 rows** (used if not specified)
  - **Maximum allowed: 2,000 rows** (can request up to 2000 for large datasets)

**Fuzzy matching behavior:** When `incidentType`, `problem`, or `jurisdiction` is provided, the result header includes a line showing what it matched to and the confidence score, e.g. `Incident Type Fuzzy Match: "struct fire" → "Structure Fire Commercial" (86%), "Structure Fire Chimney" (81%)`. If no fuzzy match clears the threshold, the header instead says a fallback was used. Always check this line when interpreting results — it tells you whether the filter matched what the user actually meant, and for `incidentType`/`problem` it may list several matched values, not just one.

**Output:** Lightweight table with 12 columns:
- incident_number
- incident_date (date only, not full timestamp)
- hour_of_day (0–23)
- incident_type
- problem (detailed problem classification)
- address
- jurisdiction
- agency
- disposition
- response_minutes (calculated: time from phone pickup to first unit arrival)
- latitude (geographic coordinate — use for mapping and hotspot analysis)
- longitude (geographic coordinate — use for mapping and hotspot analysis)

**Large Dataset Support:** This tool is designed for broad analytical queries. If your query would return more than 400 incidents, explicitly request a higher limit up to 2,000 rows (e.g., `limit: 1500` or `limit: 2000`). Returns a slim column set ideal for context window efficiency even with large result sets.

**Note:** For custom column selection or targeted lookups, use `cad_query`.

---

### 6. `list_incident_types`
List all distinct incident types available in CAD data, to confirm valid values before filtering `cad_incident_search` or `cad_query` by `incidentType`.

**Use cases:**
- "What incident types exist in CAD?"
- "Confirm the exact spelling of an incident type before filtering"

**Parameters:** none

**Output:** Numbered list of distinct incident type strings. Cached server-side and refreshed every 6 hours.

---

### 7. `list_problem_types`
List all distinct problem codes/types available in CAD data, to confirm valid values before filtering `cad_incident_search` or `cad_query` by `problem`.

**Use cases:**
- "What problem codes exist in CAD?"
- "Confirm the exact problem code before filtering"

**Parameters:** none

**Output:** Numbered list of distinct problem code strings. Cached server-side and refreshed every 6 hours.

---

### 8. `list_jurisdictions`
List all distinct jurisdictions/departments available in CAD data. Prefer this over the static Jurisdictions Reference table below when you need to confirm current values, since it reflects live data.

**Use cases:**
- "What jurisdictions are in CAD?"
- "Confirm the exact jurisdiction spelling before filtering"

**Parameters:** none

**Output:** Numbered list of distinct jurisdiction strings. Cached server-side and refreshed every 6 hours.

---

### 9. `cad_query`
Execute custom SQL SELECT queries against the `cad` table for ad-hoc analysis.

**Use cases:**
- "How many calls had response times over 10 minutes?"
- "Show locations with the highest call volume"
- "Query specific incident codes and their patterns"

**Parameters:**
- `sql` (required): SELECT query (must reference `cad` and be SELECT-only)
- `limit` (optional): Max rows to return (default: 500, max: 10000)

**Validation:** Query must be SELECT-only and reference `cad`

---

### 10. `cad_neris_join`
Join CAD and NERIS incident data using timestamp-based matching, for **historical** analysis where both CAD and NERIS records exist.

**Use cases:**
- "Show fire incidents from last month with full NERIS narrative and RMS details"
- "Compare CAD response times against NERIS-reported incident types for Q1"

**Parameters:**
- `startDate` (required): Start date (YYYY-MM-DD)
- `endDate` (required): End date (YYYY-MM-DD)
- `jurisdiction` (optional): Filter by CAD jurisdiction
- `agency` (optional): Filter by CAD agency ("FIRE" or "LAW")
- `includeUnmatched` (optional, default `false`): Include CAD records with no NERIS match

**⚠️ Not for recent or real-time incidents:** NERIS records are created *after the fact*, during fire department intake/reporting — they can lag dispatch by hours to days. With the default `includeUnmatched: false`, an incident that dispatched minutes or hours ago will not appear here even though it's a valid, active CAD incident. **For "recent," "today," "last 24 hours," or "most recent incident" queries, always use `cad_incident_search` first.** Reach for `cad_neris_join` only when the user explicitly wants NERIS-enriched fields (RMS narrative, submission status, etc.) or is analyzing a historical period where NERIS matching has had time to complete.

**If this tool says "no NERIS-matched incidents" but mentions unmatched CAD incidents exist:** that is not a dead end — it means the CAD data is there but too recent to have a NERIS match. Immediately follow up with `cad_incident_search` (or retry with `includeUnmatched: true`) rather than reporting "no results" to the user.

### 11. `render_turnout_report`
Generate and publish a daily turnout analysis report covering one fire-department day (06:00–06:00, not midnight-to-midnight). Aggregates call volume and avg turnout by time-of-day shift, call-type breakdown, geographic hotspot clustering, and rule-based observations, then publishes an HTML report and returns a shareable URL.

**Use cases:**
- "Generate today's turnout report"
- "Build a daily analysis report for yesterday"

**Parameters:**
- `datePreset` (required): `"today"` (06:00 today → 06:00 tomorrow) or `"yesterday"` (06:00 yesterday → 06:00 today)

**What it does under the hood** (for context if debugging or extending it — this tool pulls its own data, no manual query assembly needed):
- Queries `cad`, filtered to `jurisdiction = 'Franklin FD'`, for all incidents in the 24-hour window (dispatch timestamp is `response_date`) to compute total calls, call-type breakdown, shift-based call volume, and geographic hotspot clusters (incidents within 0.5 miles of each other)
- Avg turnout (both the summary-grid figure and the per-shift "By Time of Day" turnout chart) / best response come from real AVL breadcrumb data, not a CAD column: a single batched query against `avl` (filtered to `jurisdiction = 'Franklin FD'`) for the whole period computes each unit's turnout as the seconds between its first breadcrumb and its first `speed > 0` breadcrumb per incident (same method as `avl_incident_response_time`, just aggregated across every incident at once instead of one call per incident) — incidents with no AVL data in the period simply don't contribute, so most rows/shifts in an older period will show `—`/a gap in the chart, that's expected, not a bug
- Generates rule-based observations (recurring medical/behavioral-health hotspots, AVL data-retention coverage) — if no rule fires, the section is omitted

**Output:** Publishes to a public URL (e.g., `https://mcp.franklintn.gov/cad-reports/turnout-2026-07-08-1720627200000.html`, timestamped so re-running for the same day never overwrites a prior report) and auto-deletes after 7 days — same pattern as `render_breadcrumb_report`.

---

## Query Prioritization: Recent vs. Historical Incidents

**Always start with `cad_incident_search` for recent, live, or "most recent" incident queries** (e.g., "any structure fires today?", "show fire calls in the last 24 hours"). CAD dispatch data is available immediately; `cad_neris_join` will silently omit these incidents because their NERIS record doesn't exist yet.

| Query type | Tool |
|---|---|
| Recent/live incidents, "today," "last N hours/days" | `cad_incident_search` (use `datePreset` for quick ranges) |
| Incident type / problem / jurisdiction filtering | `cad_incident_search` with `incidentType`, `problem`, or `jurisdiction` |
| NERIS-enriched historical analysis (narrative, RMS status) | `cad_neris_join` |
| Detailed single-incident timeline (breadcrumbs, milestone timestamps) | `cad` milestone columns (via `cad_query`) + AVL tools, optionally enriched with `neris_get_incident` |

If `cad_neris_join` returns no results or fewer than expected for a recent date range, retry with `cad_incident_search` before concluding there's no incident data.

---

## Critical Distinction: Agency vs. Jurisdiction

**IMPORTANT:** When Claude needs to filter for a specific department (e.g., "Franklin PD" or "Franklin FD"), use the **`jurisdiction`** column, NOT `agency`.

- **`jurisdiction`** = Specific department (e.g., "FRANKLIN PD", "Franklin FD", "FVPD", "Williamson Co SO")
  - This is what you use when someone asks: "What calls did Franklin PD handle?"
  - Examples: "FRANKLIN PD", "Franklin FD", "BWPD", "Dickson Co SO"

- **`agency`** = General category type (e.g., LAW, FIRE, EMA, ANIMAL)
  - This is broader classification
  - Use when asking: "What types of calls do law enforcement handle?" (LAW) vs fire (FIRE)

**All CAD tools filter by jurisdiction** to target specific departments. Use `list_jurisdictions` to confirm the exact spelling and format live from the database (see the reference table below for common values, but confirm before relying on it).

---

## Key Columns Reference

When using `cad_query`, these columns are available on the `cad` table:

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigint | Primary key |
| `incident_number` | varchar | Unique incident ID |
| `response_date` | timestamp | **Use for date filtering** |
| `agency` | varchar | Broad category (e.g., "FIRE", "LAW") |
| `jurisdiction` | varchar | **Use for department filtering** (e.g., "FRANKLIN PD") |
| `incident_type` | varchar | **Use for call type filtering** |
| `problem` | varchar | Detailed problem classification |
| `location` | varchar | Incident location description |
| `address`, `city`, `zip`, `county` | varchar | Geographic data |
| `latitude`, `longitude` | double precision | Coordinates |
| `phone_pick_up_time` | timestamp | When call was received |
| `first_call_taking_keystroke_time` | timestamp | When dispatch began |
| `call_entered_queue_time` | timestamp | Queue timestamp |
| `call_taking_complete_time` | timestamp | Call taking finished |
| `call_closed_time` | timestamp | Incident closed |
| `first_unit_assigned_time` | timestamp | First unit assignment time |
| `first_unit_enroute_time` | timestamp | First unit left station |
| `first_unit_arrived_time` | timestamp | First unit arrived at scene |
| `disposition` | varchar | Call outcome/resolution |
| `active_call` | smallint | Active flag (0/1) |

Note: these are **incident-level** milestones (one timestamp per incident), not per-unit status changes — there is no separate activity/status log in this schema.

---

## Example Queries

### Peak Hours Analysis
```
Tool: cad_calls_by_hour
Parameters: jurisdiction="FRANKLIN PD", startDate="2025-06-01", endDate="2025-06-30"
Interpretation: Identify which hours see peak call volume to optimize shift patterns
```

### Weekly Staffing Planning
```
Tool: cad_calls_by_day_of_week
Parameters: startDate="2025-01-01", endDate="2025-06-01"
Interpretation: Monday-Sunday pattern over 6 months; use to recommend staffing adjustments
```

### Incident Type Distribution
```
Tool: cad_top_call_types
Parameters: limit=15, startDate="2025-01-01", endDate="2025-06-01"
Interpretation: Top 15 incident types; compare to training curriculum and resource allocation
```

### MVC Incident Analysis (Large Dataset)
```
Tool: cad_incident_search
Parameters:
  incidentType="MVC"
  jurisdiction="FRANKLIN PD"
  startDate="2025-03-01"
  endDate="2025-06-01"
  limit: 2000
Interpretation: Comprehensive dataset of all motor vehicle collisions in Franklin PD over 3 months; explicitly request higher limit to capture full dataset beyond default 400 rows
```

### Custom Response Time Analysis
```
Tool: cad_query
SQL: SELECT agency, EXTRACT(EPOCH FROM (first_unit_arrived_time - phone_pick_up_time)) / 60 AS response_min
     FROM cad
     WHERE response_date >= '2025-01-01'
     ORDER BY response_min DESC
     LIMIT 100
Interpretation: Units with longest response times; identify process bottlenecks
```

---

## Context for Claude

When analyzing CAD data:

1. **Always specify date ranges** — CAD data spans multiple years; constrain queries to relevant periods (e.g., "last 30 days", "this quarter")

2. **Filter by jurisdiction when relevant** — Franklin has multiple dispatch jurisdictions; narrow analysis unless comparing across departments

3. **Use `cad_calls_by_hour` for staffing** — Peak hours directly inform shift scheduling and resource positioning

4. **Use `cad_calls_by_day_of_week` for trend planning** — Weekday/weekend patterns reveal structural demand differences

5. **Use `cad_top_call_types` for training focus** — High-frequency call types warrant procedural training investment

6. **Use `cad_incident_search` for broad incident analysis** — When analyzing many incidents (e.g., "all MVCs in Franklin"), use this slim-column tool to avoid context window overflow. Returns essential details without raw timestamps.

7. **Breadcrumb reports are published, not displayed** — When calling `render_breadcrumb_report` via the AVL skill, the report is published to a public URL and does NOT appear in this chat. The tool returns an HTTPS link—tell the user to click it to view the report in their browser. The report can be shared with anyone (no auth required).

8. **Use `cad_query` for deep dives** — When a pre-built tool doesn't fit the question, write a targeted SELECT. Best for targeted lookups and custom analysis, not for broad queries returning many rows.

9. **Response times matter** — The milestone timestamp columns (`phone_pick_up_time` → `first_unit_arrived_time`, etc.) track dispatch efficiency; use for performance metrics. Supplement with AVL `avl_incident_response_time` tool for GPS-derived metrics like first movement (departure) and last breadcrumb (arrival).

10. **Coordinates available** — `longitude`/`latitude` enable geographic clustering and hotspot analysis

11. **Disposition codes** — Outcome classification (e.g., arrest, medical transport, false alarm) enables outcome analysis

12. **No write access** — All tools are SELECT-only; CAD data is read-only for analysis

13. **Confirm values before filtering** — `incidentType`, `problem`, and `jurisdiction` on `cad_incident_search` are all fuzzy-matched, so exact spelling usually isn't required. If results still look off, call `list_incident_types`, `list_problem_types`, or `list_jurisdictions` to check valid values before assuming no data exists.

14. **Use `datePreset` for quick relative-date queries** — For "last 24 hours", "last 7 days", or "last 30 days" requests, pass `datePreset` to `cad_incident_search` instead of computing `startDate`/`endDate` manually.

15. **Never default to `cad_neris_join` for recent incidents** — It only returns CAD records matched to a NERIS record, and NERIS records lag dispatch by hours to days. Use `cad_incident_search` first for anything "recent," "today," or "most recent"; reserve `cad_neris_join` for historical, NERIS-enriched analysis. See "Query Prioritization" above.

16. **No per-unit activity log** — Unlike some CAD systems, this schema has no per-unit status-change stream (no "Disp"/"Enrt"/"On Scene" events per apparatus). When building timelines, use the incident-level milestone columns on `cad` (`first_unit_assigned_time`, `first_unit_enroute_time`, `first_unit_arrived_time`, `call_closed_time`, etc.) instead.

---

## Typical Workflows

### Operational Planning
1. Run `cad_calls_by_hour` to identify peak hours
2. Run `cad_calls_by_day_of_week` to confirm weekly patterns
3. Run `cad_top_call_types` to see dominant incident types
4. **Recommendation:** Adjust shift start times and staffing levels based on peaks

### Incident Response Training
1. Run `cad_top_call_types` (limit: 10)
2. For each top type, run `cad_query` to find example cases and patterns
3. **Recommendation:** Develop training curriculum focused on high-frequency incidents

### Response Time Analysis
1. Run `cad_query` with response time calculations
2. Filter by jurisdiction and date range
3. Compare against benchmarks
4. **Recommendation:** Identify bottlenecks (phone-to-queue delay, queue-to-dispatch, etc.)

### Mutual Aid & Surge Planning
1. Run `cad_calls_by_day_of_week` and `cad_calls_by_hour`
2. Identify peak demand periods
3. Run `cad_query` to cross-reference jurisdictions during peaks
4. **Recommendation:** Pre-position mutual aid agreements; stage resources before peaks

### Building Breadcrumb Reports (CAD + AVL + NERIS Timeline)

**⚠️ MANDATORY:** Every `timelineEvents` entry must come from an actual tool call's returned data (`cad` milestone timestamps via `cad_query`/`cad_incident_search`, `avl_track`, or `neris_get_incident`) — never fabricate or narrate a plausible-sounding event. CAD and AVL data always exist for a dispatched incident — there's no valid reason to omit either. NERIS is the only source that can legitimately be missing, and only because the incident is too recent (personnel haven't submitted/locked it yet, typically hours to days after dispatch) — for anything older than a day or two, treat a missing NERIS match as a signal to re-check your lookup, not a reason to skip it. Most reports you build SHOULD include NERIS timestamps.

1. Start with a specific incident number (e.g., from `cad_incident_search` results)
2. **Required:** Look up the incident's milestone timestamps — `phone_pick_up_time`, `first_unit_assigned_time`, `first_unit_enroute_time`, `first_unit_arrived_time`, `call_closed_time` — via `cad_query` (`SELECT * FROM cad WHERE incident_number = '...'`). These are incident-level (one set per incident, not per unit).
3. **Required:** Call `avl_track` with that `incidentNumber` to get GPS breadcrumbs for every responding unit
4. **Required — do not skip by default:** Look up the matching NERIS record. CAD and NERIS share no common incident number, so **do not** use `cad_neris_join` here (it's for bulk historical correlation, and gates on a match). Instead call `neris_list_incidents` with `onsetDateMin`/`onsetDateMax` set to a tight window around the CAD incident's `first_unit_assigned_time` (same day, ±5 minutes, widen to ±10–15 if nothing turns up), and confirm by overlapping address/units. NERIS and CAD clocks round independently by a few seconds, so match by proximity, not exact equality. If found, use its fields unconditionally — the point of the NERIS section is to let a reader visually compare NERIS-reported timestamps against the AVL/CAD timeline. Only skip the NERIS section if no record exists yet. Then call `neris_get_incident` for the full record and pull **every populated timestamp** (per-unit `resources.units[]` fields like `dispatch`/`enroute`/`onScene`/`staged`/`atPatient`/`cancelledEnroute`/hospital-transport fields/`clearedScene`, plus incident-level `incidentTimes` fields like `commandEstablished`/`sizeupComplete`/`waterOnFire`/`fireUnderControl`) as `dot-neris` breadcrumb events — not just the 4 fields shown in the report's summary grid. See `avl.md`'s render_breadcrumb_report section for the full field list.
5. Merge all three datasets into a sorted `timelineEvents` array:
   - CAD incident-level milestones (dispatched, enroute, arrived, closed) use `dot-cad`
   - AVL breadcrumb positions and movement (GPS tracks, speed changes) use `dot-avl`
   - Every populated NERIS timestamp from step 4 — use `dot-neris`. If NERIS data was found, the timeline must contain `dot-neris` entries, not just the summary grid.
6. Call `render_breadcrumb_report` with the merged `timelineEvents` array and the NERIS fields (if found in step 4)
7. **Before calling the tool, verify:** did you pull CAD milestones, call AVL, and check NERIS? Does `timelineEvents` include `dot-neris` entries unless you confirmed no NERIS record exists yet? If either answer is no, go back — don't render an incomplete report.
8. **⚠️ Important:** The report is published to a public server and NOT displayed in this chat
   - A **shareable HTTPS URL** is returned (e.g., `https://mcp.franklintn.gov/cad-reports/breadcrumb-2606139582-1720627200000.html`) — the filename includes a timestamp, so re-running for the same incident always gets a fresh URL instead of silently overwriting a previous report
   - **Click the URL** in the response to view the report in your browser
   - Share the link with team members or stakeholders—no authentication required
   - Reports auto-delete after 7 days
9. **Result:** Complete dispatch-to-arrival narrative with CAD milestones, unit movement, and NERIS timestamps, accessible via public URL

---

## Jurisdictions Reference

This table is illustrative, not authoritative — always confirm current values with `list_jurisdictions`, which reflects live data:

| Code | Full Name |
|------|-----------|
| FVPD | Fairview Police Department |
| FKPD | Franklin Police Department |
| SHPD | Spring Hill Police Department |
| BWPD | Brentwood Police Department |
| NVPD | Nolensville Police Department |
| WCSO | Williamson County Sheriff's Office |
| MNPD | Metropolitan Nashville Police Department |
| Franklin FD | Franklin Fire Department |
| Fairview FD | Fairview Fire Department |
| Brentwood FD | Brentwood Fire Department |
| Williamson Fire Rescue | Williamson Fire Rescue |
| Arrington FD | Arrington Fire Department |
| Spring Hill FD | Spring Hill Fire Department |
| Nolensville FD | Nolensville Fire Department |
| Dickson Co SO | Dickson County Sheriff's Office |
| Hickman Co SO | Hickman County Sheriff's Office |
| Cheatham Co SO | Cheatham County Sheriff's Office |
| Maury Co SO | Maury County Sheriff's Office |
| Marshall Co SO | Marshall County Sheriff's Office |
| Rutherford Co SO | Rutherford County Sheriff's Office |
| Williamson Co EMA | Williamson County Emergency Management Agency |
| Williamson Co Rescue Squad | Williamson County Rescue Squad |
| Animal Control | Animal Control |
| ANML CTRL | Animal Control |
| NULL | Unknown/Unspecified |

---

## Notes

- All timestamps are in local time (US Central)
- Date parameters use YYYY-MM-DD format
- Jurisdiction values match the list above exactly (including case and spacing) — confirm with `list_jurisdictions`
- Query results default to 500 rows; increase `limit` parameter as needed (max 10000)
- No write access — all tools are SELECT-only
