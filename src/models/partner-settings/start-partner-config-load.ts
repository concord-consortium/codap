import { startPartnerConfigLoad } from "./partner-config"

/*
 * Imported for its side effect from the application entry point, which holds rendering until the
 * promise settles: the cloud-file-manager fixes its providers and labels when it starts, so partner
 * settings can't apply late. Undefined when the url names no partner config, so nothing waits.
 */
export const partnerConfigLoad = startPartnerConfigLoad()
