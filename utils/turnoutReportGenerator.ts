import { executeQuery } from "../tools/mssql/connection"

export interface TurnoutReportData {
  dateRange: { start: Date; end: Date }
  totalCalls: number
  avgTurnout: number
  avgTurnoutSampleSize: number
  peakPeriodCalls: number
  peakPeriodPercent: number
  bestResponseTime: number
  bestResponseUnit: string
  callVolumeByShift: { shift: string; count: number }[]
  avgTurnoutByShift: { shift: string; avgTurnout: number; sampleSize: number }[]
  callTypeBreakdown: { type: string; count: number; percent: number; avgTurnout?: number }[]
  hotspots: {
    location: string | null
    lat: number
    lng: number
    callCount: number
    incidentTypes: string[]
  }[]
  noteworthyIncidents: {
    time: string
    address: string
    incidentType: string
    detail: string
  }[]
  recommendations: {
    tone: "default" | "success"
    text: string
  }[]
}

// Medical/behavioral-health call types that, clustered at one address, suggest a recurring
// social-services need rather than a one-off emergency.
const SOCIAL_SERVICES_KEYWORDS = ["overdose", "poisoning", "psych", "sick person", "seizure", "welfare"]

const generateRecommendations = (data: {
  hotspots: TurnoutReportData["hotspots"]
  totalCalls: number
  avgTurnoutSampleSize: number
}): TurnoutReportData["recommendations"] => {
  const recommendations: TurnoutReportData["recommendations"] = []

  const socialServicesHotspot = data.hotspots.find(
    (h) => h.callCount >= 3 && h.incidentTypes.some((t) => SOCIAL_SERVICES_KEYWORDS.some((kw) => t.toLowerCase().includes(kw)))
  )
  if (socialServicesHotspot) {
    recommendations.push({
      tone: "default",
      text: `<strong>${socialServicesHotspot.location || "Recurring hotspot"}:</strong> ${socialServicesHotspot.callCount}-call pattern (${socialServicesHotspot.incidentTypes.join(", ")}) suggests an underlying social services issue. Recommend follow-up and potential referral.`,
    })
  }

  const avlCoveragePercent = data.totalCalls > 0 ? Math.round((data.avgTurnoutSampleSize / data.totalCalls) * 100) : 0
  if (avlCoveragePercent < 50) {
    recommendations.push({
      tone: "default",
      text: `<strong>Data Retention:</strong> Only ${avlCoveragePercent}% of incidents have AVL-derived turnout data due to the 48-hour retention window. Shift-based reporting (06:00–06:00) improves capture going forward.`,
    })
  }

  return recommendations
}

// Geographic distance in miles (haversine formula)
const getDistanceMiles = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 3959 // Earth radius in miles
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.asin(Math.sqrt(a))
  return R * c
}

// Cluster incidents by proximity (within 0.5 miles)
const clusterIncidents = (
  incidents: Array<{
    incidentNumber: string
    address: string
    latitude: number
    longitude: number
    incidentType: string
  }>
): Array<{
  location: string | null
  lat: number
  lng: number
  callCount: number
  incidentTypes: string[]
}> => {
  const clusters: Array<{
    location: string | null
    lat: number
    lng: number
    incidents: typeof incidents
  }> = []
  const threshold = 0.5 // miles

  for (const incident of incidents) {
    let foundCluster = false
    for (const cluster of clusters) {
      const distance = getDistanceMiles(incident.latitude, incident.longitude, cluster.lat, cluster.lng)
      if (distance < threshold) {
        cluster.incidents.push(incident)
        foundCluster = true
        break
      }
    }
    if (!foundCluster) {
      clusters.push({
        location: incident.address,
        lat: incident.latitude,
        lng: incident.longitude,
        incidents: [incident],
      })
    }
  }

  return clusters
    .filter((c) => c.incidents.length > 1) // Only return hotspots with 2+ incidents
    .sort((a, b) => b.incidents.length - a.incidents.length)
    .map((c) => ({
      location: c.location,
      lat: c.lat,
      lng: c.lng,
      callCount: c.incidents.length,
      incidentTypes: [...new Set(c.incidents.map((i) => i.incidentType))],
    }))
}

export const generateTurnoutReportData = async (startTime: Date, endTime: Date): Promise<TurnoutReportData> => {
  // Format dates for SQL: YYYY-MM-DD HH:MM:SS
  const formatDate = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19)
  const startStr = formatDate(startTime)
  const endStr = formatDate(endTime)

  // Query all incidents in the period. vw_CAD_All has no per-incident "response time" or
  // "date/time" column — the dispatch timestamp is [Response Date], and turnout/response
  // times only exist as AVL breadcrumb data (queried separately below), matching how
  // avl_incident_response_time computes it (first breadcrumb → first Speed>0 breadcrumb).
  const incidents = await executeQuery(
    `
    SELECT
      [Incident Number],
      [Incident Type],
      [Problem],
      [Address],
      [Latitude],
      [Longitude],
      [Response Date]
    FROM [claude].[vw_CAD_All]
    WHERE [Response Date] >= '${startStr}' AND [Response Date] < '${endStr}'
    AND [Jurisdiction] = 'Franklin FD'
    AND [Latitude] IS NOT NULL AND [Longitude] IS NOT NULL
    AND [Latitude] != 0 AND [Longitude] != 0
    ORDER BY [Response Date] ASC
    `
  )

  if (incidents.length === 0) {
    throw new Error(`No incidents found between ${startStr} and ${endStr}`)
  }

  // Calculate summary stats
  const totalCalls = incidents.length

  // AVL-derived turnout (dispatch/first-breadcrumb → first movement) per unit per incident,
  // batched across the whole period rather than one AVL call per incident. AVL retention is
  // only ~48h, so most incidents in an older period will have none — that's expected.
  const avlTurnouts = await executeQuery(
    `
    SELECT
      [Incident Number] AS incident_number,
      [Vehicle Name] AS unit,
      DATEDIFF(
        second,
        MIN([Date / Time]),
        MIN(CASE WHEN Speed > 0 THEN [Date / Time] END)
      ) AS turnout_seconds
    FROM [claude].[vw_AVL_FFD_Incident]
    WHERE [Date / Time] >= '${startStr}' AND [Date / Time] < '${endStr}'
    GROUP BY [Incident Number], [Vehicle Name]
    HAVING MIN(CASE WHEN Speed > 0 THEN [Date / Time] END) IS NOT NULL
    `
  )

  // Best (fastest) unit turnout per incident represents that incident's response time
  const bestTurnoutByIncident = new Map<string, { seconds: number; unit: string }>()
  avlTurnouts
    .filter((r) => typeof r.turnout_seconds === "number" && r.turnout_seconds > 0 && r.turnout_seconds < 1800)
    .forEach((r) => {
      const existing = bestTurnoutByIncident.get(r.incident_number)
      if (!existing || r.turnout_seconds < existing.seconds) {
        bestTurnoutByIncident.set(r.incident_number, { seconds: r.turnout_seconds, unit: r.unit })
      }
    })

  const avlTracked = incidents
    .map((i) => ({ ...i, avlTurnout: bestTurnoutByIncident.get(i["Incident Number"]) }))
    .filter((i) => i.avlTurnout !== undefined)
  const avgTurnout =
    avlTracked.length > 0
      ? Math.round(avlTracked.reduce((sum, i) => sum + i.avlTurnout!.seconds, 0) / avlTracked.length)
      : 0

  // Peak period: determine which shift had the most calls
  const shiftBoundaries = [
    { label: "Day Start (06:00-12:00)", start: 6, end: 12 },
    { label: "Peak (12:00-18:00)", start: 12, end: 18 },
    { label: "Evening (18:00-00:00)", start: 18, end: 24 },
    { label: "Night (00:00-06:00)", start: 0, end: 6 },
  ]

  const inShift = (responseDate: string, shift: { start: number; end: number }) => {
    const hour = new Date(responseDate).getHours()
    if (shift.start < shift.end) {
      return hour >= shift.start && hour < shift.end
    } else {
      return hour >= shift.start || hour < shift.end
    }
  }

  const callVolumeByShift = shiftBoundaries.map((shift) => ({
    shift: shift.label,
    count: incidents.filter((i) => inShift(i["Response Date"], shift)).length,
  }))

  const avgTurnoutByShift = shiftBoundaries.map((shift) => {
    const shiftTracked = avlTracked.filter((i) => inShift(i["Response Date"], shift))
    return {
      shift: shift.label,
      avgTurnout:
        shiftTracked.length > 0
          ? Math.round(shiftTracked.reduce((sum, i) => sum + i.avlTurnout!.seconds, 0) / shiftTracked.length)
          : 0,
      sampleSize: shiftTracked.length,
    }
  })

  const peakShift = callVolumeByShift.reduce((max, s) => (s.count > max.count ? s : max))
  const peakPeriodCalls = peakShift.count
  const peakPeriodPercent = Math.round((peakPeriodCalls / totalCalls) * 100)

  // Best response — fastest AVL-derived turnout across all tracked incidents in the period
  const bestResponse = avlTracked.slice().sort((a, b) => a.avlTurnout!.seconds - b.avlTurnout!.seconds)[0]
  const bestResponseTime = bestResponse ? bestResponse.avlTurnout!.seconds : 0
  const bestResponseUnit = bestResponse ? bestResponse.avlTurnout!.unit : "—"

  // Call type breakdown
  const callTypeMap = new Map<string, { count: number; totalResponseTime: number; responseCount: number }>()
  incidents.forEach((i) => {
    const type = i["Incident Type"] || "Unknown"
    if (!callTypeMap.has(type)) {
      callTypeMap.set(type, { count: 0, totalResponseTime: 0, responseCount: 0 })
    }
    const data = callTypeMap.get(type)!
    data.count++
    const turnout = bestTurnoutByIncident.get(i["Incident Number"])
    if (turnout) {
      data.totalResponseTime += turnout.seconds
      data.responseCount++
    }
  })

  const callTypeBreakdown = Array.from(callTypeMap.entries())
    .map(([type, data]) => ({
      type,
      count: data.count,
      percent: Math.round((data.count / totalCalls) * 100),
      avgTurnout: data.responseCount > 0 ? Math.round(data.totalResponseTime / data.responseCount) : undefined,
    }))
    .sort((a, b) => b.count - a.count)

  // Geographic hotspots
  const incidentsWithCoords = incidents
    .filter((i) => i.Latitude && i.Longitude)
    .map((i) => ({
      incidentNumber: i["Incident Number"],
      address: i.Address || "Unknown",
      latitude: parseFloat(i.Latitude),
      longitude: parseFloat(i.Longitude),
      incidentType: i["Incident Type"] || "Unknown",
    }))

  const hotspots = clusterIncidents(incidentsWithCoords)

  // Noteworthy incidents (structure fires, high-acuity, etc.)
  const noteworthyIncidents = incidents
    .filter((i) => {
      const type = (i["Incident Type"] || "").toLowerCase()
      return type.includes("structure fire") || type.includes("mvc") || type.includes("entrapment")
    })
    .slice(0, 3) // Top 3
    .map((i) => {
      const date = new Date(i["Response Date"])
      const time = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
      return {
        time,
        address: i.Address || "Unknown",
        incidentType: i["Incident Type"] || "Unknown",
        detail: `Incident #${i["Incident Number"]}`,
      }
    })

  const recommendations = generateRecommendations({
    hotspots,
    totalCalls,
    avgTurnoutSampleSize: avlTracked.length,
  })

  return {
    dateRange: { start: startTime, end: endTime },
    totalCalls,
    avgTurnout,
    avgTurnoutSampleSize: avlTracked.length,
    peakPeriodCalls,
    peakPeriodPercent,
    bestResponseTime,
    bestResponseUnit: bestResponseUnit,
    callVolumeByShift,
    avgTurnoutByShift,
    callTypeBreakdown,
    hotspots,
    noteworthyIncidents,
    recommendations,
  }
}
