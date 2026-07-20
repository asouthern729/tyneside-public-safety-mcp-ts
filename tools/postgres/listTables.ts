import { executeQuery } from "./connection"
import { z } from "zod"

export const listTablesTool = {
  name: "list_tables",
  description: "List all tables in the public schema of the Postgres database.",
  inputSchema: z.object({}),
  handler: (async () => {
    const tables = await executeQuery(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `)

    return {
      content: [
        {
          type: "text" as const,
          text: `Tables in public schema:\n${ tables.map((t) => `- ${ t.table_name }`).join("\n") }`,
        },
      ],
    } as any
  }) as any,
}
