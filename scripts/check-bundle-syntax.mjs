#!/usr/bin/env node
/*
 * Parses every JavaScript file in a production build at the syntax level of the oldest Chrome CODAP
 * supports (kEcmaVersion), and fails if any file uses newer syntax, including newer regular expression flags.
 *
 * webpack copies dependency code into the bundle without transpiling it, and a browser that meets syntax
 * it doesn't know rejects the whole file, so a single dependency update can keep CODAP from loading at all.
 * This checks syntax only: a newer built-in function such as Object.groupBy() parses at any level, and
 * fails only when it is called.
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

function jsFilesIn(target) {
  if (!fs.existsSync(target)) return []
  if (!fs.statSync(target).isDirectory()) return [target]
  return fs.readdirSync(target, { recursive: true })
    .map(file => path.join(target, file))
    .filter(file => /\.m?js$/.test(file) && fs.statSync(file).isFile())
    .sort()
}

function checkFile(file) {
  const source = fs.readFileSync(file, "utf8")
  try {
    parse(source, { ecmaVersion: kEcmaVersion, sourceType: file.endsWith(".mjs") ? "module" : "script" })
    return true
  } catch (error) {
    const { pos = 0 } = error
    const excerpt = source.slice(Math.max(0, pos - kContext), pos + kContext).replace(/\s+/g, " ")
    console.error(`${file}: ${error.message}`)
    console.error(`  near: ${excerpt}`)
    return false
  }
}

const targets = process.argv.slice(2)
const files = (targets.length ? targets : ["dist"]).flatMap(jsFilesIn)
if (!files.length) {
  console.error("No JavaScript files to check; build first with `npm run build:webpack`")
  process.exit(2)
}
const failures = files.filter(file => !checkFile(file))
if (failures.length) {
  console.error(`\n${failures.length} of ${files.length} files use syntax newer than ES${kEcmaVersion}, ` +
    "which older browsers supported by CODAP can't parse")
  process.exit(1)
}
console.log(`${files.length} files parse as ES${kEcmaVersion}`)
