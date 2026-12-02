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

// Chrome 103, which many school Chromebooks that no longer get updates are stuck on, supports all syntax
// through ES2022.
const kEcmaVersion = 2022

// characters of source shown on each side of an error, since a minified bundle is one long line
const kContext = 60

const kScriptFile = /\.m?js$/
const kHtmlFile = /\.html$/
// a script element without a src attribute
const kInlineScript = /<script\b((?:(?!\bsrc=)[^>])*)>([\s\S]*?)<\/script>/gi
// a type attribute that names something other than JavaScript, such as application/json
const kNonJsType = /\btype=(?!["']?(?:text\/javascript|module)\b)/i

function filesIn(target) {
  if (!fs.existsSync(target)) return []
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
  return [...text.matchAll(kInlineScript)]
    .filter(([, attributes]) => !kNonJsType.test(attributes))
    .map(([, attributes, source], index) => ({
      label: `${file} (inline script ${index + 1})`, source, isModule: /\btype=["']?module\b/i.test(attributes)
    }))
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

const targets = process.argv.slice(2)
const sources = (targets.length ? targets : ["dist"]).flatMap(filesIn).flatMap(sourcesIn)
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
