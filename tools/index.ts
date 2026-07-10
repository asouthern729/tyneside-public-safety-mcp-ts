export { listTablesTool } from "./mssql/listTables"
export { describeTableTool } from "./mssql/describeTable"
export { executeQueryTool } from "./mssql/executeQuery"
export { getTablePreviewTool } from "./mssql/getTablePreview"

export { listIncidentTypesTool, listProblemTypesTool, listJurisdictionsTool } from "./incident-lookup"

export { listUnitsTool, listUnitsByTypeTool } from "./avl-lookup"

export { listCapabilitiesTool } from "./capabilities-lookup"

export { listNerisIncidentsTool } from "./neris/listIncidents"
export { getNerisIncidentTool } from "./neris/getIncident"

export { cadCallVolumeTool, cadCallsByHourTool, cadCallsByDayOfWeekTool, cadTopCallTypesTool, cadIncidentSearchTool, cadIncidentActivityLogTool, cadQueryTool, cadUnitCapabilitiesTool, cadCapabilityUnitsTool, renderTurnoutReportTool } from "./cad"

export { cadNerisJoinTool } from "./combined"

export { avlUnitMovementStartTool, avlUnitTrackTool, avlIncidentTrackTool, avlIncidentResponseTimeTool, avlQueryTool, renderBreadcrumbReportTool } from "./avl"

// Default export with all tools as array
import {
  listTablesTool,
  describeTableTool,
  executeQueryTool,
  getTablePreviewTool,
  listIncidentTypesTool,
  listProblemTypesTool,
  listJurisdictionsTool,
  listUnitsTool,
  listUnitsByTypeTool,
  listCapabilitiesTool,
  listNerisIncidentsTool,
  getNerisIncidentTool,
  cadCallVolumeTool,
  cadCallsByHourTool,
  cadCallsByDayOfWeekTool,
  cadTopCallTypesTool,
  cadIncidentSearchTool,
  cadIncidentActivityLogTool,
  cadQueryTool,
  cadUnitCapabilitiesTool,
  cadCapabilityUnitsTool,
  renderTurnoutReportTool,
  cadNerisJoinTool,
  avlUnitMovementStartTool,
  avlUnitTrackTool,
  avlIncidentTrackTool,
  avlIncidentResponseTimeTool,
  avlQueryTool,
  renderBreadcrumbReportTool,
} from "./index"

export default [
  listTablesTool,
  describeTableTool,
  executeQueryTool,
  getTablePreviewTool,
  listIncidentTypesTool,
  listProblemTypesTool,
  listJurisdictionsTool,
  listUnitsTool,
  listUnitsByTypeTool,
  listCapabilitiesTool,
  listNerisIncidentsTool,
  getNerisIncidentTool,
  cadCallVolumeTool,
  cadCallsByHourTool,
  cadCallsByDayOfWeekTool,
  cadTopCallTypesTool,
  cadIncidentSearchTool,
  cadIncidentActivityLogTool,
  cadQueryTool,
  cadUnitCapabilitiesTool,
  cadCapabilityUnitsTool,
  renderTurnoutReportTool,
  cadNerisJoinTool,
  avlUnitMovementStartTool,
  avlUnitTrackTool,
  avlIncidentTrackTool,
  avlIncidentResponseTimeTool,
  avlQueryTool,
  renderBreadcrumbReportTool,
]
