import { executeQuery, ServerKey } from "./connection"
import { z } from "zod"

export const listTablesTool = {
  name: "list_tables",
  description: "List all views in the specified database server. Valid serverKey values: 'cad' (GISAVL — CAD and AVL views)",
  inputSchema: z.object({
    serverKey: z.enum(["cad"]).optional().describe("Database server key (default: 'cad')"),
  }),
  handler: (async ({ serverKey = "cad" }: { serverKey?: string }) => {
    const views = await executeQuery(
      `
      SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_TYPE = 'VIEW'
      ORDER BY TABLE_NAME
    `,
      serverKey as ServerKey
    )

    return {
      content: [
        {
          type: "text" as const,
          text: `Views in GISAVL database:\n${ views.map((v) => `- ${ v.TABLE_NAME }`).join("\n") }`,
        },
      ],
    } as any
  }) as any,
}
