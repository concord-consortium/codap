/*
 * Builds partner-settings.json from the partner settings registry at build time, by running
 * buildPartnerSettingsManifest() from src/models/partner-settings/partner-settings-manifest.ts.
 * webpack.config.js is plain JavaScript, so the TypeScript modules are transpiled and evaluated here;
 * they may import only each other (relative imports in the same folder), which is all this loader resolves.
 */
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const ts = require("typescript")

const kPartnerSettingsDir = path.join(__dirname, "../src/models/partner-settings")

function loadTsModule(file, cache = {}) {
  if (cache[file]) return cache[file].exports
  const module = { exports: {} }
  cache[file] = module
  const source = fs.readFileSync(file, "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  })
  const localRequire = request => {
    if (!request.startsWith("./")) {
      const name = path.basename(file)
      throw new Error(`${name} imports "${request}"; partner settings modules may only import each other`)
    }
    return loadTsModule(path.join(path.dirname(file), `${request}.ts`), cache)
  }
  vm.runInNewContext(outputText, { module, exports: module.exports, require: localRequire })
  return module.exports
}

function partnerSettingsManifestJson() {
  const { buildPartnerSettingsManifest } =
    loadTsModule(path.join(kPartnerSettingsDir, "partner-settings-manifest.ts"))
  return JSON.stringify(buildPartnerSettingsManifest(), null, 2)
}

module.exports = { partnerSettingsManifestJson }
