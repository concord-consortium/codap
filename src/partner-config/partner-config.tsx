import { createRoot } from "react-dom/client"
import { PartnerConfigApp } from "./partner-config-app"
import "./partner-config.scss"

createRoot(document.getElementById("partner-config-app") as HTMLElement).render(<PartnerConfigApp />)
