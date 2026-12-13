import { Clock, LinkIcon } from "lucide-react";
import { t } from "../i18n";
import { appName } from "../appName";
import { Logo } from "../components/Logo";

/**
 * Page vue par le destinataire d'un lien de partage expiré ou inconnu.
 * Paperless redirige ces liens vers /accounts/login/?sharelink_expired=1
 * (ou ?sharelink_notfound=1) : on affiche un message clair au lieu de la connexion.
 */
export function shareLinkError(): "expired" | "notfound" | null {
  if (!/^\/accounts\/login\/?$/.test(location.pathname)) return null;
  const p = new URLSearchParams(location.search);
  if (p.has("sharelink_expired")) return "expired";
  if (p.has("sharelink_notfound")) return "notfound";
  return null;
}

export function ShareLinkError({ kind }: { kind: "expired" | "notfound" }) {
  const expired = kind === "expired";
  return (
    <div className="standalone">
      <div className="standalone-card">
        <span className="standalone-badge">{expired ? <Clock size={22} /> : <LinkIcon size={22} />}</span>
        <h1>{expired ? t("This link has expired") : t("Link not found")}</h1>
        <p>
          {expired
            ? t("The shared document can no longer be opened with this link: it is past its expiry date.")
            : t("This share link does not exist or was deleted by the person who created it.")}
        </p>
        <p className="muted">{t("Ask the person who sent it to you for a new link.")}</p>
        <a href="/" className="standalone-foot">
          <Logo /> {appName()}
        </a>
      </div>
    </div>
  );
}
