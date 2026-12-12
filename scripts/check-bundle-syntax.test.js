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

  function check(...targets) {
    return spawnSync(process.execPath, [kScript, ...(targets.length ? targets : [dir])], { encoding: "utf8" })
  }

  it("passes ES2022 syntax, including class fields and private methods", () => {
    write("assets/a.js", "class A { #x = 1; static y = /a/d; #m() {} has(o) { return #x in o } }")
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

  it("fails a file that uses an ES2022 class static block, which Safari 15 can't parse", () => {
    write("assets/index.js", "class A { static y = 1 }\nclass B { static { this.type = \"item\" } }")
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("Class static blocks are not supported before Safari 16.4 (2:10)")
    expect(result.stderr).toContain("1 of 1 scripts use syntax newer than ES2022 or class static blocks")
  })

  it("passes flat CSS, including rules inside @layer and @media", () => {
    write("assets/a.js", "const ok = 1")
    write("assets/a.css", "@layer rdg { .rdg { color: red } @media (hover) { .rdg:hover { color: blue } } }")
    const result = check()
    expect(result.stderr).toBe("")
    expect(result.stdout).toContain("1 stylesheets have no native CSS nesting")
    expect(result.status).toBe(0)
  })

  it.each([
    [".rdg { color: red; &[aria-selected=true] { color: blue } }", "1:20"],
    [".rdg {\n  color: red;\n  @media (hover) { color: blue }\n}", "3:3"]
  ])("fails a stylesheet with native CSS nesting: %s", (css, position) => {
    write("assets/a.js", "const ok = 1")
    write("assets/ok.css", ".flat { color: red }")
    write("assets/main.css", css)
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(
      `${path.join(dir, "assets/main.css")}: Native CSS nesting is not supported before Chrome 112 or Safari 16.5 (${position})`)
    expect(result.stderr).toContain("1 of 2 stylesheets use native CSS nesting")
  })

  it("checks a stylesheet given as the only target", () => {
    write("assets/flat.css", ".rdg { color: red }")
    write("assets/nested.css", ".rdg { &:hover { color: blue } }")
    const passing = check(path.join(dir, "assets/flat.css"))
    expect(passing.stdout).toBe("1 stylesheets have no native CSS nesting\n")
    expect(passing.status).toBe(0)
    const failing = check(path.join(dir, "assets/nested.css"))
    expect(failing.stderr).toContain("1 of 1 stylesheets use native CSS nesting")
    expect(failing.status).toBe(1)
  })

  it("fails a default dist that has stylesheets but no JavaScript", () => {
    write("dist/assets/main.css", ".rdg { color: red }")
    const result = spawnSync(process.execPath, [kScript], { cwd: dir, encoding: "utf8" })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("No JavaScript to check")
  })

  it("shows the code around an error, on one line", () => {
    write("assets/index.js", `// ${"x".repeat(100)}\nconst ok = 1\nconst percentSign = /%/gv\nconst after = 2`)
    const result = check()
    expect(result.stderr).toMatch(/\n {2}near: x+ const ok = 1 const percentSign = \/%\/gv const after = 2\n/)
    expect(result.stderr).not.toContain("// x")
  })

  it("parses an .mjs file as a module", () => {
    write("assets/a.mjs", "import x from \"y\"\nexport default x")
    expect(check().status).toBe(0)
  })

  it("parses a .js file and a classic inline script as scripts, not modules", () => {
    write("assets/a.js", "with (Math) var r = max(1, 2)")
    write("index.html", "<script>with (Math) var r = max(1, 2)</script>")
    const result = check()
    expect(result.stdout).toContain("2 scripts parse as ES2022")
    expect(result.status).toBe(0)
  })

  it("checks dist in the current folder when given no target", () => {
    write("dist/assets/index.js", "const percentSign = /%/gv")
    const result = spawnSync(process.execPath, [kScript], { cwd: dir, encoding: "utf8" })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(path.join("dist", "assets", "index.js"))
  })

  it("checks a single file given as the target", () => {
    write("assets/a.js", "const percentSign = /%/gv")
    write("assets/b.js", "const ok = 1")
    const result = check(path.join(dir, "assets/b.js"))
    expect(result.stdout).toContain("1 scripts parse as ES2022")
    expect(result.status).toBe(0)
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

  it("numbers an inline script by its position among all the file's script elements", () => {
    write("index.html", [
      `<script src="assets/a.js"></script>`,
      `<script type="application/json">{}</script>`,
      `<script>var re = /x/v</script>`
    ].join("\n"))
    expect(check().stderr).toContain("index.html (inline script 3)")
  })

  it("fails when there is nothing to check, so a missing build can't pass", () => {
    write("readme.txt", "no scripts here")
    expect(check().status).toBe(2)
    expect(check(path.join(dir, "missing")).status).toBe(2)
  })

  it("fails when a target doesn't exist, even if another one passes", () => {
    write("assets/a.js", "const ok = 1")
    const result = check(dir, path.join(dir, "missing"))
    expect(result.status).toBe(2)
    expect(result.stderr).toContain(`Not found: ${path.join(dir, "missing")}`)
  })
})
