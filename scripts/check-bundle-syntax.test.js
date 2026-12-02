const { spawnSync } = require("child_process")
const fs = require("fs")
const os = require("os")
const path = require("path")

const kScript = path.join(__dirname, "check-bundle-syntax.mjs")

describe("check-bundle-syntax", () => {
  let dir

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-bundle-syntax-"))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function write(file, text) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), text)
  }

  function check() {
    return spawnSync(process.execPath, [kScript, dir], { encoding: "utf8" })
  }

  it("passes ES2022 syntax, including class fields and static blocks", () => {
    write("assets/a.js", "class A { #x = 1; static y = /a/d; static { this.z = 1 } has(o) { return #x in o } }")
    write("assets/b.js", "const n = a?.b ?? 0")
    const result = check()
    expect(result.stderr).toBe("")
    expect(result.stdout).toContain("2 scripts parse as ES2022")
    expect(result.status).toBe(0)
  })

  it("fails a file that uses the ES2024 v regular expression flag", () => {
    write("assets/ok.js", "const ok = 1")
    write("assets/index.js", "const percentSign = /%/gv")
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(path.join(dir, "assets/index.js"))
    expect(result.stderr).toContain("Invalid regular expression flag")
    expect(result.stderr).toContain("1 of 2 scripts")
  })

  it("parses an .mjs file as a module", () => {
    write("assets/a.mjs", "import x from \"y\"\nexport default x")
    expect(check().status).toBe(0)
  })

  it("checks the inline scripts in an html file, but not external or non-JavaScript ones", () => {
    write("index.html", [
      // a browser ignores the body of a script with a src
      `<script defer src=assets/a.js>var re = /x/v</script>`,
      `<script type="application/json">{"not": "a script", "re": /x/v}</script>`,
      `<script type="importmap">{"imports": {}, "re": /x/v}</script>`,
      `<script>var ok = 1</script>`,
      `<script type="module">import x from "y"</script>`,
      `<script type="text/javascript">var alsoOk = 2</script>`,
      `<script data-note="a > b">var stillOk = 3</script>`,
      `<!-- <script>var re = /x/v</script> -->`,
      `<template><script>var re = /x/v</script></template>`
    ].join("\n"))
    const passing = check()
    expect(passing.stdout).toContain("4 scripts parse as ES2022")
    expect(passing.status).toBe(0)
  })

  it.each([
    `<script>var re = /x/v</script>`,
    `<script type="">var re = /x/v</script>`,
    `<script type = "application/javascript">var re = /x/v</script>`,
    `<script TYPE=text/ecmascript>var re = /x/v</script>`,
    `<script type="module">var re = /x/v</script>`,
    `<script data-src="a.js">var re = /x/v</script>`,
    `<script data-type="application/json">var re = /x/v</script>`,
    `<script>var re = /x/v</script >`,
    `<script>var re = /x/v</script\n>`,
    `<script>// </script\u00A0>\nvar re = /x/v</script>`,
    `<!-- <script>var ok = 2</script> --><script>var re = /x/v</script>`,
    `<script>\n<!--\n// <script>\n// </script>\nvar re = /x/v\n</script>`
  ])("fails a browser-run inline script with newer syntax: %s", element => {
    write("index.html", `<script>var ok = 1</script>\n${element}`)
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("index.html (inline script 2)")
  })

  it("fails when there is nothing to check, so a missing build can't pass", () => {
    write("readme.txt", "no scripts here")
    expect(check().status).toBe(2)
    expect(spawnSync(process.execPath, [kScript, path.join(dir, "missing")]).status).toBe(2)
  })
})
