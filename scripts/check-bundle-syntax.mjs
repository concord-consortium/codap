#!/usr/bin/env node
/*
 * Fails if any JavaScript in a build, whether a .js file or a script inlined in an .html file, uses syntax
 * newer than kEcmaVersion, or class static blocks, or if any .css file uses native CSS nesting. See
 * "Building" in README.md for why.
 *
 * usage: node scripts/check-bundle-syntax.mjs [file-or-folder ...]   (default: dist)
 */
import { Parser } from "acorn"
import fs from "node:fs"
import path from "node:path"
import { parse as parseHtml } from "parse5"
import postcss from "postcss"

const kEcmaVersion = 2022

// ES2022 except for class static blocks, which Safari 15 (iPadOS 15) doesn't parse
const BundleParser = Parser.extend(BaseParser => class extends BaseParser {
  parseClassStaticBlock(node) {
    this.raise(node.start, "Class static blocks are not supported before Safari 16.4")
  }
})

// characters of source shown on each side of an error, since a minified bundle is one long line
const kContext = 60

const kScriptFile = /\.m?js$/
const kHtmlFile = /\.html$/
const kStyleFile = /\.css$/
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
    .filter(file => [kScriptFile, kHtmlFile, kStyleFile].some(re => re.test(file)) && fs.statSync(file).isFile())
    .sort()
}

// each JavaScript source in a file, with a label for reporting and whether it is a module
function sourcesIn(file) {
  if (kStyleFile.test(file)) return []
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
    BundleParser.parse(source, { ecmaVersion: kEcmaVersion, sourceType: isModule ? "module" : "script" })
    return true
  } catch (error) {
    const { pos = 0 } = error
    const excerpt = source.slice(Math.max(0, pos - kContext), pos + kContext).replace(/\s+/g, " ")
    console.error(`${label}: ${error.message}`)
    console.error(`  near: ${excerpt}`)
    return false
  }
}

// a rule or at-rule inside a style rule is native CSS nesting, which Chrome before 112, Safari before 16.5
// and Firefox before 117 drop
function checkStylesheet(file) {
  const source = fs.readFileSync(file, "utf8")
  let nested
  try {
    postcss.parse(source, { from: file }).walk(node => {
      if (!nested && node.parent?.type === "rule" && ["rule", "atrule"].includes(node.type)) nested = node
    })
  } catch (error) {
    console.error(`${file}: ${error.message}`)
    return false
  }
  if (!nested) return true
  const pos = nested.source.start.offset
  const excerpt = source.slice(Math.max(0, pos - kContext), pos + kContext).replace(/\s+/g, " ")
  const { line, column } = nested.source.start
  console.error(`${file}: Native CSS nesting is not supported before Chrome 112 or Safari 16.5 (${line}:${column})`)
  console.error(`  near: ${excerpt}`)
  return false
}

const isDefaultTarget = process.argv.length <= 2
const targets = isDefaultTarget ? ["dist"] : process.argv.slice(2)
const missing = targets.filter(target => !fs.existsSync(target))
if (missing.length) {
  console.error(`Not found: ${missing.join(", ")}${isDefaultTarget ? "; build first with `npm run build:webpack`" : ""}`)
  process.exit(2)
}
const files = targets.flatMap(filesIn)
const sources = files.flatMap(sourcesIn)
const stylesheets = files.filter(file => kStyleFile.test(file))
// a build always has JavaScript, so its absence from dist means a missing build; a target named explicitly
// may be a stylesheet alone
if (isDefaultTarget ? !sources.length : !sources.length && !stylesheets.length) {
  console.error(`No ${isDefaultTarget ? "JavaScript" : "JavaScript or CSS"} to check; build first with \`npm run build:webpack\``)
  process.exit(2)
}
const failures = sources.filter(source => !check(source))
const styleFailures = stylesheets.filter(file => !checkStylesheet(file))
if (failures.length) {
  console.error(`\n${failures.length} of ${sources.length} scripts use syntax newer than ES${kEcmaVersion} or class static blocks`)
}
if (styleFailures.length) {
  console.error(`\n${styleFailures.length} of ${stylesheets.length} stylesheets use native CSS nesting`)
}
if (failures.length || styleFailures.length) process.exit(1)
if (sources.length) console.log(`${sources.length} scripts parse as ES${kEcmaVersion}`)
if (stylesheets.length) console.log(`${stylesheets.length} stylesheets have no native CSS nesting`)
