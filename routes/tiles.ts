import { Express } from 'express'

interface CacheEntry {
  data: Buffer
  expires: number
}

const tileCache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes
const OSM_USER_AGENT = 'FranklinTN-PublicSafety-MCP/1.0 (andrew.southern@franklintn.gov)'

export const setupTileProxy = (app: Express) => {
  app.get('/publicsafety/tiles/osm/:z/:x/:y', async (req, res) => {
    try {
      const { z, x, y } = req.params

      // Validate tile coordinates
      const zoom = parseInt(z, 10)
      const xTile = parseInt(x, 10)
      const yTile = parseInt(y, 10)

      if (isNaN(zoom) || isNaN(xTile) || isNaN(yTile)) {
        return res.status(400).send('Invalid tile coordinates')
      }

      if (zoom < 0 || zoom > 19) {
        return res.status(400).send('Zoom level must be between 0 and 19')
      }

      if (xTile < 0 || yTile < 0) {
        return res.status(400).send('X and Y tile coordinates must be non-negative')
      }

      const cacheKey = `${zoom}/${xTile}/${yTile}`

      // Check cache
      const cached = tileCache.get(cacheKey)
      if (cached && cached.expires > Date.now()) {
        return res.set('Content-Type', 'image/png').send(cached.data)
      }

      // Fetch from OSM
      const osmUrl = `https://tile.openstreetmap.org/${zoom}/${xTile}/${yTile}.png`
      const response = await fetch(osmUrl, {
        headers: {
          'User-Agent': OSM_USER_AGENT,
        },
      })

      if (!response.ok) {
        return res.status(response.status).send(`OSM tile server returned ${response.status}`)
      }

      const arrayBuffer = await response.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)

      // Store in cache
      tileCache.set(cacheKey, {
        data: buffer,
        expires: Date.now() + CACHE_TTL_MS,
      })

      res.set('Content-Type', 'image/png').send(buffer)
    } catch (error) {
      console.error('[Tile Proxy Error]', error)
      res.status(502).send('Failed to fetch tile from OSM')
    }
  })
}
