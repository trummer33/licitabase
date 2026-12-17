import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function localApiRoutes(): Plugin {
  return {
    name: 'licitaflow-local-api-routes',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
        if (pathname !== '/api/analyze-document' && pathname !== '/api/pncp-contracts') return next()

        try {
          const route = pathname.slice('/api/'.length)
          const module = await server.ssrLoadModule(`/api/${route}.ts`)
          await module.default(request, response)
        } catch (error) {
          server.ssrFixStacktrace(error as Error)
          response.statusCode = 500
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ error: 'Falha interna na rota da aplicação.' }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'VERCEL_OIDC_TOKEN']) {
    if (!process.env[key] && env[key]) process.env[key] = env[key]
  }

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react(), localApiRoutes()],
    server: { host: '0.0.0.0' },
  }
})
