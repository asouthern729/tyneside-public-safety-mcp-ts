import { writeFileSync } from "fs"
import { z } from "zod"

export const renderBreadcrumbReportTool = {
  name: "render_breadcrumb_report",
  description: "Generate and publish an HTML breadcrumb report by populating the AVL/CAD/NERIS template with incident data. Report is automatically saved to the public server and returns a shareable URL. Reports are automatically deleted after 7 days. Automatically selects appropriate template based on NERIS data availability.",
  inputSchema: z.object({
    // Header / metadata
    incidentNumber: z.string().describe("CAD incident number"),
    incidentType: z.string().describe("Incident type (e.g., 'Structure Fire · Cooking/Appliance')"),
    incidentAddress: z.string().describe("Incident address"),
    incidentDate: z.string().describe("Incident date (e.g., 'Jun 1, 2026')"),
    nerisIncidentNumber: z.string().optional().describe("NERIS incident number (e.g., '26-0004966') — omit NERIS section if empty"),
    nerisStatus: z.string().optional().describe("NERIS status (e.g., 'Locked · Submitted')"),

    // Stats
    statUnits: z.string().describe("Total units dispatched"),
    statOnscene: z.string().describe("Units confirmed on scene"),
    statFirstArrival: z.string().describe("First arrival time in MM:SS format"),
    statDuration: z.string().describe("Total duration in MM:SS format"),
    badge: z.string().optional().describe("Agency badge/logo identifier"),
    unitId: z.string().optional().describe("Unit identifier or designation"),

    // NERIS details (all optional — entire section omitted if no incident number provided)
    nerisOnsetTime: z.string().optional().describe("NERIS onset time (HH:MM:SS)"),
    nerisTypeFriendly: z.string().optional().describe("Human-readable NERIS type"),
    nerisUnits: z.string().optional().describe("Comma-separated unit list from NERIS"),
    nerisDispatchCode: z.string().optional().describe("NERIS dispatch code"),
    nerisDispatched: z.string().optional().describe("NERIS dispatched time (HH:MM:SS)"),
    nerisEnroute: z.string().optional().describe("NERIS unit en route clock time (HH:MM:SS), from resources.units[].enroute. Not an elapsed duration."),
    nerisOnscene: z.string().optional().describe("NERIS unit on-scene clock time (HH:MM:SS), from resources.units[].onScene. Not an elapsed duration."),
    nerisTurnout: z.string().optional().describe("NERIS turnout duration (elapsed MM:SS), from resources.units[].turnoutDuration"),
    nerisTravel: z.string().optional().describe("NERIS travel duration (elapsed MM:SS), from resources.units[].travelDuration"),
    nerisOnsceneDur: z.string().optional().describe("NERIS on-scene duration (elapsed MM:SS), from resources.units[].onSceneDuration"),
    nerisResponse: z.string().optional().describe("NERIS response duration (elapsed MM:SS), from resources.units[].responseDuration"),
    nerisCallArrival: z.string().optional().describe("NERIS call arrival clock time (HH:MM:SS) — when the 911 call reached dispatch, from incidentTimes.dispatchCallArrival. Not an elapsed duration."),
    nerisCleared: z.string().optional().describe("NERIS cleared time (HH:MM:SS)"),

    // Timeline events (JSON string of array)
    timelineEvents: z.string().describe("JSON array of timeline events. Each event: {time: 'HH:MM:SS', type: 'dot-cad|dot-avl|dot-neris', title: string, desc: string, isDim?: boolean, isSmall?: boolean, section?: string}"),

    // Footer
    totalBreadcrumbs: z.string().describe("Total breadcrumb record count"),
    totalApparatus: z.string().describe("Total unique apparatus count"),
  }),
  handler: (async (input: any) => {
    try {
      // Select template based on NERIS data availability
      const hasNerisData = !!(input.nerisIncidentNumber && input.nerisIncidentNumber.trim() !== "")
      const TEMPLATE_URL = hasNerisData
        ? "https://mcp.franklintn.gov/claude-templates/avl-breadcrumb.html"
        : "https://mcp.franklintn.gov/claude-templates/avl-breadcrumb-no-neris.html"

      // Fetch appropriate template from production server
      const response = await fetch(TEMPLATE_URL)
      if (!response.ok) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error fetching template: HTTP ${response.status} ${response.statusText}`,
            },
          ],
        }
      }

      let html = await response.text()

      // Normalize statOnscene to always be a count (integer)
      let statOnsceneValue = input.statOnscene
      if (statOnsceneValue) {
        // If it's already a number, use as-is
        if (/^\d+$/.test(statOnsceneValue.trim())) {
          statOnsceneValue = statOnsceneValue.trim()
        } else if (statOnsceneValue.includes(",")) {
          // It's a comma-separated unit list like "D6FK, E41FK, L3FK" — count the units
          statOnsceneValue = String(statOnsceneValue.split(",").length)
        } else {
          // It's a single unit name like "D6FK" — treat as 1 unit on scene
          statOnsceneValue = "1"
        }
      }

      // Replace header/metadata placeholders
      html = html.replace(/\[INCIDENT_NUMBER\]/g, input.incidentNumber)
      html = html.replace(/\[INCIDENT_TYPE\]/g, input.incidentType)
      html = html.replace(/\[INCIDENT_ADDRESS\]/g, input.incidentAddress)
      html = html.replace(/\[INCIDENT_DATE\]/g, input.incidentDate)
      // NERIS header only present if using full template (hasNerisData = true)
      html = html.replace(/\[NERIS_INCIDENT_NUMBER\]/g, input.nerisIncidentNumber || "")
      html = html.replace(/\[NERIS_STATUS\]/g, input.nerisStatus || "")
      html = html.replace(/\[BADGE\]/g, input.badge || "")
      html = html.replace(/\[UNIT_ID\]/g, input.unitId || "")

      // Replace stats
      html = html.replace(/\[STAT_UNITS\]/g, input.statUnits)
      html = html.replace(/\[STAT_ONSCENE\]/g, statOnsceneValue)
      html = html.replace(/\[STAT_FIRST_ARRIVAL\]/g, input.statFirstArrival)
      html = html.replace(/\[STAT_DURATION\]/g, input.statDuration)

      // Replace NERIS details (only present in full template when hasNerisData = true)
      html = html.replace(/\[NERIS_ONSET_TIME\]/g, input.nerisOnsetTime || "")
      html = html.replace(/\[NERIS_TYPE_FRIENDLY\]/g, input.nerisTypeFriendly || "")
      html = html.replace(/\[NERIS_UNITS\]/g, input.nerisUnits || "")
      html = html.replace(/\[NERIS_DISPATCH_CODE\]/g, input.nerisDispatchCode || "")
      html = html.replace(/\[NERIS_DISPATCHED\]/g, input.nerisDispatched || "")
      html = html.replace(/\[NERIS_TURNOUT\]/g, input.nerisTurnout || "")
      html = html.replace(/\[NERIS_ENROUTE\]/g, input.nerisEnroute || "")
      html = html.replace(/\[NERIS_TRAVEL\]/g, input.nerisTravel || "")
      html = html.replace(/\[NERIS_ONSCENE\]/g, input.nerisOnscene || "")
      html = html.replace(/\[NERIS_ONSCENE_DUR\]/g, input.nerisOnsceneDur || "")
      html = html.replace(/\[NERIS_RESPONSE\]/g, input.nerisResponse || "")
      html = html.replace(/\[NERIS_CALL_ARRIVAL\]/g, input.nerisCallArrival || "")
      html = html.replace(/\[NERIS_CLEARED\]/g, input.nerisCleared || "")

      // Replace footer
      html = html.replace(/\[TOTAL_BREADCRUMBS\]/g, input.totalBreadcrumbs)
      html = html.replace(/\[TOTAL_APPARATUS\]/g, input.totalApparatus)

      // Safeguard: Remove any remaining unreplaced placeholders. Matches only all-caps
      // [PLACEHOLDER_TOKEN] identifiers, not arbitrary bracketed content, so it can't
      // accidentally strip legitimate bracketed text elsewhere in the template.
      html = html.replace(/\[[A-Z_][A-Z0-9_]*\]/g, "")

      // Parse timeline events and replace
      let timelineHtml = ""
      try {
        const events = JSON.parse(input.timelineEvents)
        timelineHtml = renderTimelineEvents(events)
      } catch (e) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error parsing timelineEvents JSON: ${e instanceof Error ? e.message : String(e)}`,
            },
          ],
        }
      }

      // Find and replace timeline section
      // Timeline bounds: <div class="timeline"> ... </div><!-- /timeline -->
      const timelineStartIdx = html.indexOf('<div class="timeline">')
      const timelineEndIdx = html.indexOf("</div><!-- /timeline -->")
      if (timelineStartIdx !== -1 && timelineEndIdx !== -1) {
        const beforeTimeline = html.substring(0, timelineStartIdx)
        const afterTimeline = html.substring(timelineEndIdx + "</div><!-- /timeline -->".length)
        html = beforeTimeline + '<div class="timeline">\n' + timelineHtml + afterTimeline
      }

      // Write report to public reports directory. Each generation gets a unique filename
      // (incident number + timestamp) so re-running for the same incident never overwrites
      // a previous report — the URL is cached by nginx as "immutable" for 7 days, so two
      // different reports must never share one.
      const reportsDir = "/var/www/html/cad-reports"
      const filename = `breadcrumb-${input.incidentNumber}-${Date.now()}.html`
      const filepath = `${reportsDir}/${filename}`
      const publicUrl = `https://mcp.franklintn.gov/cad-reports/${filename}`

      try {
        writeFileSync(filepath, html, "utf-8")
      } catch (writeErr) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error writing report to disk: ${writeErr instanceof Error ? writeErr.message : String(writeErr)}\n\nReport generated successfully but could not be saved. HTML follows:\n\n${html}`,
            },
          ],
        }
      }

      // Return success with public URL
      return {
        content: [
          {
            type: "text" as const,
            text: `✓ Breadcrumb report generated and published for incident ${input.incidentNumber}\n\n📍 Public URL: ${publicUrl}\n\nReport will be automatically deleted after 7 days.\n\n---\n\n${html}`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error rendering breadcrumb report: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  }) as any,
}

const renderTimelineEvents = (events: any[]): string => {
  let html = `    <div class="timeline-spine"></div>\n`

  let currentSection = ""

  for (const event of events) {
    // Add divider if section changes
    if (event.section && event.section !== currentSection) {
      currentSection = event.section
      html += `
    <!-- ── ${event.section.toUpperCase()} ──────────────────────────────────────────── -->
    <div class="divider">
      <div class="divider-line"></div>
      <div class="divider-label">${event.section}</div>
      <div class="divider-line"></div>
    </div>
`
    }

    const dotClass = event.type || "dot-cad"
    const isSmall = event.isSmall ? " dot-sm" : ""
    const isDim = event.isDim ? ' class="dim"' : ""

    html += `
    <div class="event">
      <div class="event-time">${event.time}</div>
      <div class="event-dot-col"><div class="dot${isSmall} ${dotClass}"></div></div>
      <div class="event-content">
        <div class="event-title"${isDim}>${event.title}</div>
        <div class="event-desc">${event.desc}</div>
      </div>
    </div>
`
  }

  html += `\n  </div><!-- /timeline -->`

  return html
}
