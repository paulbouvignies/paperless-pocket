import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Proxy /api vers Paperless local : même origine, pas de CORS.
// Le cookie de session de localhost:8000 est retiré : sinon DRF ferait
// de l'auth par session et exigerait un jeton CSRF sur les écritures.
export default defineConfig({
  plugins: [react()],
  // « vite preview » sert aux tests, dont l'API est simulée : aucun relais vers un vrai Paperless.
  preview: { proxy: {} },
  server: {
    port: 5173,
    proxy: {
      // Liens de partage : même chemin qu'en production (relayé par nginx).
      "/share": { target: "http://127.0.0.1:8000", changeOrigin: true },
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("proxyReq", (req) => req.removeHeader("cookie"));
        },
      },
    },
  },
});
