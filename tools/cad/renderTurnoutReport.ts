import { writeFileSync } from "fs"
import { z } from "zod"
import { generateTurnoutReportData } from "../../utils/turnoutReportGenerator"
import { describeError } from "../../utils/errors"

export const renderTurnoutReportTool = {
  name: "render_turnout_report",
  description: "Generate and publish a daily turnout analysis report. Report covers a 24-hour fire department day (6AM-6AM). Returns a shareable URL to the published HTML report. Reports are automatically deleted after 7 days.",
  inputSchema: z.object({
    datePreset: z.enum(["today", "yesterday"]).describe("Fire department day: 'today' (6AM today → 6AM tomorrow) or 'yesterday' (6AM yesterday → 6AM today)"),
  }),
  handler: (async ({ datePreset }: { datePreset: string }) => {
    try {
      // Calculate 6AM-6AM window based on preset
      const now = new Date()
      let startTime: Date
      let endTime: Date

      if (datePreset === "today") {
        // 6AM today → 6AM tomorrow
        startTime = new Date(now)
        startTime.setHours(6, 0, 0, 0)
        endTime = new Date(startTime)
        endTime.setDate(endTime.getDate() + 1)
      } else {
        // 6AM yesterday → 6AM today
        endTime = new Date(now)
        endTime.setHours(6, 0, 0, 0)
        startTime = new Date(endTime)
        startTime.setDate(startTime.getDate() - 1)
      }

      // If we're before 6AM today, "today" actually means yesterday
      if (datePreset === "today" && now.getHours() < 6) {
        startTime.setDate(startTime.getDate() - 1)
        endTime.setDate(endTime.getDate() - 1)
      }

      // Generate report data
      const data = await generateTurnoutReportData(startTime, endTime)

      // Fetch template
      const TEMPLATE_URL = "https://mcp.franklintn.gov/claude-templates/daily-turnout-analysis.html"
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

      // Format date range for display
      const dateStr = startTime.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
      const startTimeStr = startTime.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
      const endDateStr = endTime.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
      const endTimeStr = endTime.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
      const dateRangeStr = `${dateStr}, ${startTimeStr} → ${endDateStr}, ${endTimeStr}`

      // Replace header placeholders
      html = html.replace(/\[DATE_RANGE\]/g, dateRangeStr)

      // Replace summary grid
      html = html.replace(/\[TOTAL_CALLS\]/g, String(data.totalCalls))
      html = html.replace(/\[AVG_TURNOUT\]/g, data.avgTurnout > 0 ? `${data.avgTurnout}s` : "—")
      html = html.replace(/\[PEAK_CALLS\]/g, String(data.peakPeriodCalls))
      html = html.replace(/\[PEAK_PERCENT\]/g, `${data.peakPeriodPercent}%`)
      html = html.replace(/\[BEST_RESPONSE\]/g, data.bestResponseTime > 0 ? `${data.bestResponseTime}s` : "—")
      html = html.replace(/\[BEST_RESPONSE_UNIT\]/g, data.bestResponseUnit)

      // Replace By Time of Day charts (call volume + avg turnout, same shift buckets)
      const chartData = data.callVolumeByShift.map((s) => s.count)
      html = html.replace(/\[CHART_DATA\]/g, JSON.stringify(chartData))

      // null (not 0) for shifts with no AVL-tracked incidents, so Chart.js leaves a gap
      // instead of drawing a misleading zero-second bar
      const turnoutChartData = data.avgTurnoutByShift.map((s) => (s.sampleSize > 0 ? s.avgTurnout : null))
      html = html.replace(/\[TURNOUT_CHART_DATA\]/g, JSON.stringify(turnoutChartData))

      // Replace call type breakdown table
      let callTypeTable = ""
      data.callTypeBreakdown.forEach((ct) => {
        callTypeTable += `
          <tr>
            <td>${ct.type}</td>
            <td>${ct.count}</td>
            <td>${ct.percent}%</td>
            <td>${ct.avgTurnout ? ct.avgTurnout + "s" : "—"}</td>
          </tr>
        `
      })
      html = html.replace(/\[CALL_TYPE_ROWS\]/g, callTypeTable)

      // Replace hotspots section
      let hotspotsHtml = ""
      data.hotspots.slice(0, 3).forEach((hotspot) => {
        const tags = hotspot.incidentTypes.slice(0, 3).join(" (HH:MM), ") + " (HH:MM)"
        hotspotsHtml += `
        <div class="hotspot">
          <div class="hotspot-title">${hotspot.location || "Unknown Location"}</div>
          <div class="hotspot-meta">${hotspot.callCount} calls in 24 hours</div>
          <div class="hotspot-tags">
            ${hotspot.incidentTypes.map((t) => `<span class="tag">${t}</span>`).join("")}
          </div>
        </div>
        `
      })
      html = html.replace(/\[HOTSPOTS\]/g, hotspotsHtml)

      // Replace noteworthy incidents timeline
      let timelineHtml = ""
      data.noteworthyIncidents.forEach((incident) => {
        timelineHtml += `
        <div class="timeline-item">
          <div class="timeline-time">${incident.time}</div>
          <div class="timeline-address">${incident.address}</div>
          <div class="timeline-detail">${incident.incidentType} · ${incident.detail}</div>
        </div>
        `
      })
      html = html.replace(/\[TIMELINE_INCIDENTS\]/g, timelineHtml)

      // Replace observations & recommendations section
      if (data.recommendations.length > 0) {
        const recommendationsHtml = data.recommendations
          .map(
            (r) => `
        <div class="recommendation${r.tone === "success" ? " success" : ""}">
          <div class="recommendation-text">${r.text}</div>
        </div>
        `
          )
          .join("")
        html = html.replace(/\[RECOMMENDATIONS\]/g, recommendationsHtml)
      } else {
        const sectionStart = html.indexOf("<!-- RECOMMENDATIONS_SECTION_START -->")
        const sectionEnd = html.indexOf("<!-- RECOMMENDATIONS_SECTION_END -->")
        if (sectionStart !== -1 && sectionEnd !== -1) {
          html = html.substring(0, sectionStart) + html.substring(sectionEnd + "<!-- RECOMMENDATIONS_SECTION_END -->".length)
        }
      }

      // Safeguard: Remove any remaining unreplaced placeholders. Matches only all-caps
      // [PLACEHOLDER_TOKEN] identifiers — a blanket /\[[^\]]*\]/g would also strip the
      // legitimate JS array literals in the chart <script> block below (e.g. `labels: [...]`).
      html = html.replace(/\[[A-Z_][A-Z0-9_]*\]/g, "")

      // Write report to public reports directory. Each generation gets a unique filename
      // (date + timestamp) so re-running for the same day never overwrites a previous
      // report — the URL is cached by nginx as "immutable" for 7 days, so two different
      // reports must never share one.
      const reportsDir = "/var/www/html/cad-reports"
      const dateKey = startTime.toISOString().split("T")[0]
      const filename = `turnout-${dateKey}-${Date.now()}.html`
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
            text: `✓ Daily turnout analysis report generated for ${dateRangeStr}\n\n📍 Public URL: ${publicUrl}\n\nReport will be automatically deleted after 7 days.`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error rendering turnout report: ${describeError(error)}`,
          },
        ],
      }
    }
  }) as any,
}
