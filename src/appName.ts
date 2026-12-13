import { t } from "./i18n";
import { getPrefs } from "./prefs";

export const appName = () => getPrefs().appName.trim() || t("Documents");
