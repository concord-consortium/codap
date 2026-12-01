import { startPartnerConfigLoad } from "./partner-config"

// the `?partner=` config load, started at module load; undefined when the url names no valid config, so nothing waits
export const partnerConfigLoad = startPartnerConfigLoad()
