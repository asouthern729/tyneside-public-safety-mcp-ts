import { executeQuery, ServerKey } from "./connection"
import { z } from "zod"

export const describeTableTool = {
  name: "describe_table",
  description: "Get schema information for a view (columns, types, constraints). Use CAD_vw for call data or AVL_vw for vehicle data.",
  inputSchema: z.object({
    table: z.string().describe("Table name"),
    serverKey: z.enum(["cad"]).optional().describe("Database server key (default: 'cad')"),
  }),
  handler: (async ({ table, serverKey = "cad" }: { table: string; serverKey?: string }) => {
    const columns = await executeQuery(
      `
      SELECT
        COLUMN_NAME,
        DATA_TYPE,
        IS_NULLABLE,
        COLUMN_DEFAULT,
        CHARACTER_MAXIMUM_LENGTH
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME = '${ table }'
      ORDER BY ORDINAL_POSITION
    `,
      serverKey as ServerKey
    )

    const primaryKeys = await executeQuery(
      `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
      WHERE TABLE_NAME = '${ table }' AND CONSTRAINT_NAME LIKE 'PK%'
    `,
      serverKey as ServerKey
    )

    const pkNames = new Set(primaryKeys.map((pk) => pk.COLUMN_NAME))

    const schema = columns
      .map((col) => {
        const isPK = pkNames.has(col.COLUMN_NAME) ?
          " [PK]" :
          ""
        const nullable = col.IS_NULLABLE === "YES" ?
          " NULL" :
          " NOT NULL"
        const defaultVal = col.COLUMN_DEFAULT ?
          ` DEFAULT ${ col.COLUMN_DEFAULT }` :
          ""

        return `${ col.COLUMN_NAME }: ${ col.DATA_TYPE }${ isPK }${ nullable }${ defaultVal }`
      })
      .join("\n")

    return {
      content: [
        {
          type: "text" as const,
          text: `Schema for ${ table }:\n${ schema }`,
        },
      ],
    }
  }) as any
}
