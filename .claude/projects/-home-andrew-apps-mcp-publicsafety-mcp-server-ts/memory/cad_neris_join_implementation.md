---
name: cad_neris_join_implementation
description: CAD-NERIS timestamp-based join implementation and join key logic
metadata:
  type: project
---

## CAD-NERIS Join Implementation

**Tool name:** `cad_neris_join`

**Join logic:**
- Join key: CAD `First Unit Assigned Time` = NERIS `OnsetDate`, both truncated to second precision (milliseconds removed)
- Left join: all CAD records, NERIS data optional
- Only CAD records with non-null `First Unit Assigned Time` can join
- NERIS only contains incidents where a unit was assigned

**Key considerations:**
- CAD stores datetime with milliseconds; NERIS truncates to seconds
- Before comparing: strip milliseconds from CAD timestamp using DATETRUNC(second, ...) in SQL
- NerisIncidentNumber suffix (e.g., `_639159552175617532`) is a .NET DateTime ticks encoding of UTC onset timestamp—secondary verification only, not needed for join
- Join does NOT use address, incident number, or other identifiers (different conventions across systems)

**Parameters:**
- startDate, endDate: date range filter
- jurisdiction (optional): filter CAD by jurisdiction (e.g., "Franklin FD")
- agency (optional): filter CAD by agency (e.g., "FIRE")
- includeUnmatched (optional): include CAD records with no NERIS match

**Enrichment fields returned:**
- From CAD: Incident Number, Response Date, Phone Pick Up Time, First Unit Enroute Time, First Unit Arrived Time, all elapsed time columns, Disposition, Address, Latitude, Longitude, Agency, Jurisdiction
- From NERIS: IncidentNumber, NerisIncidentNumber, Types, Units, Status, SubmissionStatus, Address

**File locations:**
- Tool: `tools/combined/cadNerisJoin.ts`
- Index: `tools/combined/index.ts`
- Exported in: `tools/index.ts`
- Documented in: `SKILL.md` (section 6)
