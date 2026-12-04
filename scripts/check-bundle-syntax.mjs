#!/usr/bin/env node
/*
 * Fails if any JavaScript in a build, whether a .js file or a script inlined in an .html file, uses syntax
 * newer than kEcmaVersion. See "Building" in README.md for why.
 *
 * usage: node scripts/check-bundle-syntax.mjs [file-or-folder ...]   (default: dist)
 */
import { parse } from "acorn"
import fs from "node:fs"
import path from "node:path"
import { parse as parseHtml } from "parse5"

const kEcmaVersion = 2022

// characters of source shown on each side of an error, since a minified bundle is one long line
const kContext = 60

const kScriptFile = /\.m?js$/
const kHtmlFile = /\.html$/
// the type values a browser runs as a classic script (the HTML spec's JavaScript MIME types); a script
// element with any other type except "module" is a data block the browser doesn't run
const kClassicScriptTypes = new Set(["", "application/ecmascript", "application/javascript",
  "application/x-ecmascript", "application/x-javascript", "text/ecmascript", "text/javascript",
  "text/javascript1.0", "text/javascript1.1", "text/javascript1.2", "text/javascript1.3", "text/javascript1.4",
  "text/javascript1.5", "text/jscript", "text/livescript", "text/x-ecmascript", "text/x-javascript"])

// the script elements an HTML parser finds, in document order; a <template>'s contents are a separate
// fragment the browser doesn't run, so they aren't visited
function scriptElementsIn(node) {
  return (node.childNodes ?? []).flatMap(child =>
    child.nodeName === "script" ? [child] : scriptElementsIn(child))
}

function filesIn(target) {
  if (!fs.statSync(target).isDirectory()) return [target]
  return fs.readdirSync(target, { recursive: true })
    .map(file => path.join(target, file))
    .filter(file => (kScriptFile.test(file) || kHtmlFile.test(file)) && fs.statSync(file).isFile())
    .sort()
}

// each JavaScript source in a file, with a label for reporting and whether it is a module
function sourcesIn(file) {
  const text = fs.readFileSync(file, "utf8")
  if (!kHtmlFile.test(file)) return [{ label: file, source: text, isModule: file.endsWith(".mjs") }]
  return scriptElementsIn(parseHtml(text))
    .map((element, index) => {
      const attributes = new Map(element.attrs.map(({ name, value }) => [name, value]))
      const source = element.childNodes.map(child => child.value ?? "").join("")
      const type = attributes.get("type")?.trim().toLowerCase() ?? ""
      // numbered among all the file's script elements, so the number matches the element's position
      const label = `${file} (inline script ${index + 1})`
      return { attributes, label, source, isModule: type === "module", isClassic: kClassicScriptTypes.has(type) }
    })
    // a browser ignores the body of a script element that has a src
    .filter(({ attributes, isModule, isClassic }) => !attributes.has("src") && (isModule || isClassic))
}

function check({ label, source, isModule }) {
  try {
    parse(source, { ecmaVersion: kEcmaVersion, sourceType: isModule ? "module" : "script" })
    return true
  } catch (error) {
    const { pos = 0 } = error
    const excerpt = source.slice(Math.max(0, pos - kContext), pos + kContext).replace(/\s+/g, " ")
    console.error(`${label}: ${error.message}`)
    console.error(`  near: ${excerpt}`)
    return false
  }
}

const isDefaultTarget = process.argv.length <= 2
const targets = isDefaultTarget ? ["dist"] : process.argv.slice(2)
const missing = targets.filter(target => !fs.existsSync(target))
if (missing.length) {
  console.error(`Not found: ${missing.join(", ")}${isDefaultTarget ? "; build first with `npm run build:webpack`" : ""}`)
  process.exit(2)
}
const sources = targets.flatMap(filesIn).flatMap(sourcesIn)
if (!sources.length) {
  console.error("No JavaScript to check; build first with `npm run build:webpack`")
  process.exit(2)
}
const failures = sources.filter(source => !check(source))
if (failures.length) {
  console.error(`\n${failures.length} of ${sources.length} scripts use syntax newer than ES${kEcmaVersion}`)
  process.exit(1)
}
console.log(`${sources.length} scripts parse as ES${kEcmaVersion}`)
