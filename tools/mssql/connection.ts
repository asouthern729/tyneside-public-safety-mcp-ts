import { Connection, Request as TediousRequest } from "tedious"
import dotenv from "dotenv"
import { join } from "path"

dotenv.config({ path: join(__dirname, "../../../src/config/config.env"), quiet: true })

export type ServerKey = "cad"

interface ServerConfig {
  server: string
  database: string
  userName: string | undefined
  password: string | undefined
}

const serverConfigs: Record<ServerKey, ServerConfig> = {
  "cad": {
    server: process.env.PS_DB_SERVER as string,
    database: process.env.PS_DB_DATABASE as string,
    userName: process.env.PS_DB_USER,
    password: process.env.PS_DB_PASSWORD,
  },
}

const connectionPools: Record<ServerKey, Connection | null> = {
  "cad": null,
}

export const getConnection = async (serverKey: ServerKey = "cad"): Promise<Connection> => {
  const existingConnection = connectionPools[serverKey]
  if(existingConnection && !existingConnection.closed) {
    return existingConnection
  }

  const config = serverConfigs[serverKey]
  const connection = new Connection({
    server: config.server,
    authentication: {
      type: "default",
      options: {
        userName: config.userName,
        password: config.password,
      },
    },
    options: {
      database: config.database,
      encrypt: true,
      trustServerCertificate: true,
      rowCollectionOnRequestCompletion: true,
      connectTimeout: 30000,
      requestTimeout: 60000,
      useUTC: false,
    },
  })

  return new Promise((resolve, reject) => {
    connection.connect((err) => {
      if(err) {
        reject(err)
        return
      }

      // Explicitly switch to the specified database after connecting
      const useRequest = new TediousRequest(`USE [${config.database}]`, (err) => {
        if(err) {
          reject(err)
          return
        }

        connectionPools[serverKey] = connection
        resolve(connection)
      })

      connection.execSql(useRequest)
    })
  })
}

export const executeQuery = async (sql: string, serverKey: ServerKey = "cad"): Promise<any[]> => {
  const connection = await getConnection(serverKey)

  return new Promise((resolve, reject) => {
    const rows: any[] = []
    const request = new TediousRequest(sql, (err) => {
      if(err) {
        reject(err)
      } else resolve(rows)
    })

    request.on("row", (columns) => {
      const row: Record<string, any> = {}
      columns.forEach((col: { metadata: { colName: string | number }; value: any }) => {
        row[col.metadata.colName] = col.value
      })
      rows.push(row)
    })

    connection.execSql(request)
  })
}

export const closeConnection = async (serverKey: ServerKey): Promise<void> => {
  return new Promise((resolve) => {
    const connection = connectionPools[serverKey]
    if(connection && !connection.closed) {
      connection.close()
      connectionPools[serverKey] = null
    }

    resolve()
  })
}

export const closeAllConnections = async (): Promise<void> => {
  return new Promise((resolve) => {
    const keys: ServerKey[] = ["cad"]
    keys.forEach((key) => {
      const connection = connectionPools[key]
      if(connection && !connection.closed) {
        connection.close()
        connectionPools[key] = null
      }
    })

    resolve()
  })
}
