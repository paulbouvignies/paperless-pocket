import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useToken } from "./hooks";
import { appName } from "./appName";
import { lang } from "./i18n";
import { applyPrefs, usePrefs } from "./prefs";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/ui";
import { Home } from "./pages/Home";
import { Documents } from "./pages/Documents";
import { DocumentPage } from "./pages/DocumentPage";
import { Login } from "./pages/Login";
import { ShareLinkError, shareLinkError } from "./pages/ShareLinkError";
import { Manage } from "./pages/Manage";
import { Trash } from "./pages/Trash";
import { Settings } from "./pages/Settings";
import { Imports } from "./pages/Imports";
import { startAutoSync, wipeOffline } from "./offline/sync";
import "@fontsource-variable/inter";
import "./styles.css";

applyPrefs();

// networkMode "always" : sans réseau, React Query mettrait les requêtes en pause
// (ni chargement ni erreur) au lieu de laisser api() répondre depuis la copie hors ligne.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, networkMode: "always" },
    mutations: { networkMode: "always" },
  },
});

function App() {
  const token = useToken();
  const { offline } = usePrefs(); // langue, nom… : toute l'interface se redessine quand un réglage change
  useEffect(() => {
    document.documentElement.lang = lang();
    document.title = appName();
  });
  useEffect(() => {
    if (token && offline) {
      startAutoSync();
      // Précharge le lecteur PDF (et son worker) pour qu'il soit en cache et marche hors ligne.
      setTimeout(() => {
        import("./components/PdfViewer")
          .then((m) => fetch(m.workerUrl))
          .catch(() => {});
      }, 4000);
    }
    else {
      // Déconnexion ou copie désactivée : rien ne reste sur l'appareil.
      if (!token) queryClient.clear();
      wipeOffline();
    }
  }, [token, offline]);
  if (!token) return <Login />;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/documents/:id" element={<DocumentPage />} />
        <Route path="/manage" element={<Manage />} />
        <Route path="/trash" element={<Trash />} />
        <Route path="/imports" element={<Imports />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

// Destinataire d'un lien de partage expiré / inconnu : page publique, sans connexion.
const shareError = shareLinkError();

ReactDOM.createRoot(document.getElementById("root")!).render(
  shareError ? (
    <ShareLinkError kind={shareError} />
  ) : (
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </React.StrictMode>
  ),
);

// PWA : service worker en production seulement (en dev, il gênerait le rechargement à chaud).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
}
