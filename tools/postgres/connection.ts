import { Pool } from "pg"
import dotenv from "dotenv"
import { join } from "path"

dotenv.config({ path: join(__dirname, "../../../src/config/config.env"), quiet: true })

const pool = new Pool({
  host: process.env.PS_DB_SERVER,
  port: process.env.PS_DB_PORT ? parseInt(process.env.PS_DB_PORT, 10) : 5432,
  database: process.env.PS_DB_DATABASE,
  user: process.env.PS_DB_USER,
  password: process.env.PS_DB_PASSWORD,
  ssl: process.env.PS_DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
})

export const executeQuery = async (sql: string, params: any[] = []): Promise<any[]> => {
  const result = await pool.query(sql, params)
  return result.rows
}
