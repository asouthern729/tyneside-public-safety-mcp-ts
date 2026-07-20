export { listTablesTool } from "./postgres/listTables"
export { describeTableTool } from "./postgres/describeTable"
export { executeQueryTool } from "./postgres/executeQuery"
export { getTablePreviewTool } from "./postgres/getTablePreview"

export { listIncidentTypesTool, listProblemTypesTool, listJurisdictionsTool } from "./incident-lookup"

export { listUnitsTool, listUnitsByTypeTool } from "./avl-lookup"

export { listNerisIncidentsTool } from "./neris/listIncidents"
export { getNerisIncidentTool } from "./neris/getIncident"

export { cadCallVolumeTool, cadCallsByHourTool, cadCallsByDayOfWeekTool, cadTopCallTypesTool, cadIncidentSearchTool, cadQueryTool, renderTurnoutReportTool } from "./cad"

export { cadNerisJoinTool } from "./combined"

export { avlUnitMovementStartTool, avlTrackTool, avlIncidentResponseTimeTool, avlQueryTool, renderBreadcrumbReportTool } from "./avl"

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
  listNerisIncidentsTool,
  getNerisIncidentTool,
  cadCallVolumeTool,
  cadCallsByHourTool,
  cadCallsByDayOfWeekTool,
  cadTopCallTypesTool,
  cadIncidentSearchTool,
  cadQueryTool,
  renderTurnoutReportTool,
  cadNerisJoinTool,
  avlUnitMovementStartTool,
  avlTrackTool,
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
  listNerisIncidentsTool,
  getNerisIncidentTool,
  cadCallVolumeTool,
  cadCallsByHourTool,
  cadCallsByDayOfWeekTool,
  cadTopCallTypesTool,
  cadIncidentSearchTool,
  cadQueryTool,
  renderTurnoutReportTool,
  cadNerisJoinTool,
  avlUnitMovementStartTool,
  avlTrackTool,
  avlIncidentResponseTimeTool,
  avlQueryTool,
  renderBreadcrumbReportTool,
]
