import { executeQuery } from "./connection"
import { z } from "zod"

export const describeTableTool = {
  name: "describe_table",
  description: "Get schema information for a table (columns, types, constraints). Use 'cad' for call data or 'avl' for vehicle location data.",
  inputSchema: z.object({
    table: z.string().describe("Table name"),
  }),
  handler: (async ({ table }: { table: string }) => {
    const columns = await executeQuery(
      `
      SELECT
        column_name,
        data_type,
        is_nullable,
        column_default,
        character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
      `,
      [table]
    )

    const primaryKeys = await executeQuery(
      `
      SELECT kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public' AND tc.table_name = $1 AND tc.constraint_type = 'PRIMARY KEY'
      `,
      [table]
    )

    const pkNames = new Set(primaryKeys.map((pk) => pk.column_name))

    const schema = columns
      .map((col) => {
        const isPK = pkNames.has(col.column_name) ?
          " [PK]" :
          ""
        const nullable = col.is_nullable === "YES" ?
          " NULL" :
          " NOT NULL"
        const defaultVal = col.column_default ?
          ` DEFAULT ${ col.column_default }` :
          ""

        return `${ col.column_name }: ${ col.data_type }${ isPK }${ nullable }${ defaultVal }`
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
