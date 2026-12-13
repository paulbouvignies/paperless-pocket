// Interface classique de Paperless (bouton « Ouvrir dans Paperless »).
// nginx renseigne la balise <meta> au démarrage à partir de PAPERLESS_ADMIN_URL :
// une même image Docker convient donc à toutes les installations. Vide = bouton masqué.
const admin = document.querySelector<HTMLMetaElement>('meta[name="paperless-admin-url"]')?.content.trim();
export const PAPERLESS_ADMIN_URL: string | null =
  admin && /^https?:\/\//.test(admin)
    ? admin.replace(/\/$/, "")
    : import.meta.env.DEV
      ? "http://localhost:8000"
      : null;

// Les liens de partage passent par le même domaine que l'interface (/share/ relayé vers Paperless).
export const shareUrl = (slug: string) => `${location.origin}/share/${slug}`;
