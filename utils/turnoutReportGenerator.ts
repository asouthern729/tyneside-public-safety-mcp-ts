import { executeQuery } from "../tools/postgres/connection"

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
      text: `<strong>Data Retention:</strong> Only ${avlCoveragePercent}% of incidents have AVL-derived turnout data due to the retention window. Shift-based reporting (06:00–06:00) improves capture going forward.`,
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

  // Query all incidents in the period. The cad table has no per-incident "response time"
  // column — the dispatch timestamp is response_date; turnout/response times only exist
  // as AVL breadcrumb data (queried separately below), matching how
  // avl_incident_response_time computes it (first breadcrumb → first speed>0 breadcrumb).
  const incidents = await executeQuery(
    `
    SELECT
      incident_number,
      incident_type,
      problem,
      address,
      latitude,
      longitude,
      response_date
    FROM cad
    WHERE response_date >= $1 AND response_date < $2
      AND jurisdiction = 'Franklin FD'
      AND latitude IS NOT NULL AND longitude IS NOT NULL
      AND latitude != 0 AND longitude != 0
    ORDER BY response_date ASC
    `,
    [startStr, endStr]
  )

  if (incidents.length === 0) {
    throw new Error(`No incidents found between ${startStr} and ${endStr}`)
  }

  // Calculate summary stats
  const totalCalls = incidents.length

  // AVL-derived turnout (dispatch/first-breadcrumb → first movement) per unit per incident,
  // batched across the whole period rather than one AVL call per incident. AVL retention is
  // limited, so most incidents in an older period will have none — that's expected.
  const avlTurnouts = await executeQuery(
    `
    SELECT
      incident_number,
      vehicle_name AS unit,
      EXTRACT(EPOCH FROM (MIN(CASE WHEN speed > 0 THEN date_time END) - MIN(date_time)))::int AS turnout_seconds
    FROM avl
    WHERE jurisdiction = 'Franklin FD'
      AND date_time >= $1 AND date_time < $2
    GROUP BY incident_number, vehicle_name
    HAVING MIN(CASE WHEN speed > 0 THEN date_time END) IS NOT NULL
    `,
    [startStr, endStr]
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
    .map((i) => ({ ...i, avlTurnout: bestTurnoutByIncident.get(i.incident_number) }))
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
    count: incidents.filter((i) => inShift(i.response_date, shift)).length,
  }))

  const avgTurnoutByShift = shiftBoundaries.map((shift) => {
    const shiftTracked = avlTracked.filter((i) => inShift(i.response_date, shift))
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
    const type = i.incident_type || "Unknown"
    if (!callTypeMap.has(type)) {
      callTypeMap.set(type, { count: 0, totalResponseTime: 0, responseCount: 0 })
    }
    const data = callTypeMap.get(type)!
    data.count++
    const turnout = bestTurnoutByIncident.get(i.incident_number)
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
    .filter((i) => i.latitude && i.longitude)
    .map((i) => ({
      incidentNumber: i.incident_number,
      address: i.address || "Unknown",
      latitude: parseFloat(i.latitude),
      longitude: parseFloat(i.longitude),
      incidentType: i.incident_type || "Unknown",
    }))

  const hotspots = clusterIncidents(incidentsWithCoords)

  // Noteworthy incidents (structure fires, high-acuity, etc.)
  const noteworthyIncidents = incidents
    .filter((i) => {
      const type = (i.incident_type || "").toLowerCase()
      return type.includes("structure fire") || type.includes("mvc") || type.includes("entrapment")
    })
    .slice(0, 3) // Top 3
    .map((i) => {
      const date = new Date(i.response_date)
      const time = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
      return {
        time,
        address: i.address || "Unknown",
        incidentType: i.incident_type || "Unknown",
        detail: `Incident #${i.incident_number}`,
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
