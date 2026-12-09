import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// O remixicon.css declara a fonte em 5 formatos (eot, woff2, woff, ttf e svg) e o build copiaria os
// 5 para o dist, 4,7 MB no total. Os navegadores atuais leem woff2: o plugin deixa só esse formato.
function remixiconWoff2Only(): Plugin {
  return {
    name: 'docmind:remixicon-woff2',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]remixicon[\\/]fonts[\\/]remixicon\.css$/.test(id.split('?')[0])) return
      const face = /@font-face\s*{[^}]*}/
      if (!face.test(code)) {
        this.warn('remixicon.css sem @font-face: o build vai levar a fonte em todos os formatos.')
        return
      }
      return code.replace(face, '@font-face {\n  font-family: "remixicon";\n  src: url("remixicon.woff2") format("woff2");\n  font-display: swap;\n}')
    },
  }
}

// Em desenvolvimento o Vite repassa /api e /bff para apps/api.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '')
  const backend = env.DOCMIND_DEV_BACKEND || 'http://localhost:8080'
  return {
    plugins: [remixiconWoff2Only(), react()],
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      allowedHosts: true,
      proxy: {
        '/api': { target: backend, changeOrigin: true },
        '/bff': { target: backend, changeOrigin: true },
      },
    },
  }
})
