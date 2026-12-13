import { logoUrl } from "../logo";
import { usePrefs } from "../prefs";

export const Logo = ({ className }: { className?: string }) => <img src={logoUrl(usePrefs().accent)} alt="" className={className} />;
