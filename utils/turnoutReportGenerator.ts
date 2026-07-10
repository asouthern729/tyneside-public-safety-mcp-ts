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
  callTypeBreakdown: { type: string; count: number; percent: number; avgTurnout?: number }[]
  turnoutExample?: {
    incidentNumber: string
    incidentType: string
    address: string
    time: string
    units: { name: string; turnout: number }[]
  }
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

  // Query all incidents in the period
  const incidents = await executeQuery(
    `
    SELECT
      [Incident Number],
      [Incident Type],
      [Problem],
      [Address],
      [Latitude],
      [Longitude],
      [Response Time (seconds)] AS response_time_seconds
    FROM [claude].[vw_CAD_All]
    WHERE [Date / Time] >= '${startStr}' AND [Date / Time] < '${endStr}'
    AND [Latitude] IS NOT NULL AND [Longitude] IS NOT NULL
    AND [Latitude] != 0 AND [Longitude] != 0
    ORDER BY [Date / Time] ASC
    `
  )

  if (incidents.length === 0) {
    throw new Error(`No incidents found between ${startStr} and ${endStr}`)
  }

  // Calculate summary stats
  const totalCalls = incidents.length

  // Avg turnout from AVL-tracked incidents only
  const avlTracked = incidents.filter((i) => i.response_time_seconds && i.response_time_seconds > 0)
  const avgTurnout = avlTracked.length > 0 ? Math.round(avlTracked.reduce((sum, i) => sum + i.response_time_seconds, 0) / avlTracked.length) : 0

  // Peak period: determine which shift had the most calls
  const shiftBoundaries = [
    { label: "Day Start (06:00-12:00)", start: 6, end: 12 },
    { label: "Peak (12:00-18:00)", start: 12, end: 18 },
    { label: "Evening (18:00-00:00)", start: 18, end: 24 },
    { label: "Night (00:00-06:00)", start: 0, end: 6 },
  ]

  const callVolumeByShift = shiftBoundaries.map((shift) => ({
    shift: shift.label,
    count: incidents.filter((i) => {
      const hour = new Date(i["Date / Time"]).getHours()
      if (shift.start < shift.end) {
        return hour >= shift.start && hour < shift.end
      } else {
        return hour >= shift.start || hour < shift.end
      }
    }).length,
  }))

  const peakShift = callVolumeByShift.reduce((max, s) => (s.count > max.count ? s : max))
  const peakPeriodCalls = peakShift.count
  const peakPeriodPercent = Math.round((peakPeriodCalls / totalCalls) * 100)

  // Best response
  const bestResponse = avlTracked.sort((a, b) => a.response_time_seconds - b.response_time_seconds)[0]
  const bestResponseTime = bestResponse ? bestResponse.response_time_seconds : 0
  const bestResponseUnit = bestResponse ? "—" : "—" // Will be filled from AVL data if available

  // Call type breakdown
  const callTypeMap = new Map<string, { count: number; totalResponseTime: number; responseCount: number }>()
  incidents.forEach((i) => {
    const type = i["Incident Type"] || "Unknown"
    if (!callTypeMap.has(type)) {
      callTypeMap.set(type, { count: 0, totalResponseTime: 0, responseCount: 0 })
    }
    const data = callTypeMap.get(type)!
    data.count++
    if (i.response_time_seconds && i.response_time_seconds > 0) {
      data.totalResponseTime += i.response_time_seconds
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
      const date = new Date(i["Date / Time"])
      const time = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
      return {
        time,
        address: i.Address || "Unknown",
        incidentType: i["Incident Type"] || "Unknown",
        detail: `Incident #${i["Incident Number"]}`,
      }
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
    callTypeBreakdown,
    hotspots,
    noteworthyIncidents,
  }
}
