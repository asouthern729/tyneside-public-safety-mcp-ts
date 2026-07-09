import dotenv from "dotenv"
import { join } from "path"

dotenv.config({ path: join(__dirname, "../../../src/config/config.env"), quiet: true })

const BASE_URL = "https://public-api.esosuite.net/incidents/v1"
const SUBSCRIPTION_KEY = process.env.NERIS_SUBSCRIPTION_KEY || ""
const API_KEY = process.env.NERIS_API_KEY || ""

export async function nerisGet<T>(path: string, params: Record<string, any> = {}): Promise<T> {
  const url = new URL(`${ BASE_URL }${ path }`)

  for(const [key, val] of Object.entries(params)) {
    if(val !== undefined && val !== null) {
      if(Array.isArray(val)) {
        val.forEach((v) => url.searchParams.append(key, String(v)))
      } else {
        url.searchParams.set(key, String(val))
      }
    }
  }


  const res = await fetch(url.toString(), {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${ API_KEY }`,
      "X-Sub-Key": SUBSCRIPTION_KEY,
      "Accept": "application/json",
    },
  })

  if(!res.ok) {
    const errorText = await res.text()
    throw new Error(`NERIS API error ${ res.status }: ${ errorText }`)
  }

  return res.json() as Promise<T>
}
