// must come first, before any dependency can call a built-in the browser lacks
import "./utilities/polyfills"
// PROTOTYPE (layers palette): must run before CODAP reads the URL -- opens the Roller Coasters document
import "./prototype/layers-palette-prototype"
// https://github.com/welldone-software/why-did-you-render#options
// uncomment the line below to enable why-did-you-render (for development only)
// import "../why-did-you-render"
import { ChakraProvider } from '@chakra-ui/react'
import { createRoot } from "react-dom/client"
import { App } from "./components/app"
import { kCodapAppElementId } from "./components/constants"
import { theme } from "./theme"

// starts the feature-flag config fetch at module load, so it races the document
// load rather than waiting for React to mount
import "./models/feature-flags/start-feature-flag-load"

import { partnerConfigLoad } from "./models/partner-settings/start-partner-config-load"

import "./index.scss"

// Log the launch URL so testers can confirm where CODAP landed after any redirects.
// eslint-disable-next-line no-console
console.log(`CODAP launched at ${window.location.hostname}${window.location.pathname}${window.location.search}`)

// https://reactjs.org/blog/2022/03/08/react-18-upgrade-guide.html#updates-to-client-rendering-apis
const container = document.getElementById(kCodapAppElementId)
const root = createRoot(container!)
const renderApp = () => root.render(
  <ChakraProvider theme={theme}>
    <App />
  </ChakraProvider>
)
// a partner config must be applied before the first render, which waits up to 5 seconds for it
if (partnerConfigLoad) {
  partnerConfigLoad.then(renderApp)
} else {
  renderApp()
}
