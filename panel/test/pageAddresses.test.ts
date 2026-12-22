import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"

const pages = new URL("../app/pages/", import.meta.url)
const server = new URL("../../api/internal/api/", import.meta.url)

const source = readdirSync(server)
  .filter((f) => f.endsWith(".go") && !f.endsWith("_test.go"))
  .map((f) => readFileSync(new URL(f, server), "utf8"))
  .join("\n")

const consts = new Map([...source.matchAll(/^\s*(?:const )?(\w+)\s*=\s*"(\/[^"]*)"/gm)].map((m) => [m[1], m[2]]))

function valueOf(expression: string) {
  return expression
    .split("+")
    .map((part) => {
      const text = part.trim()
      if (text.startsWith('"')) return text.slice(1, -1)
      const value = consts.get(text)
      assert.ok(value, `${text} is not a path constant of the server`)
      return value
    })
    .join("")
}

function listed(name: string) {
  const list = source.match(new RegExp(`var ${name} = \\[\\]string\\{([^}]*)\\}`))?.[1]
  assert.ok(list, `${name} is gone from the server`)
  return list.split(",").map(valueOf)
}

const prefixes = listed("apiPrefixes")
const exact = listed("apiPaths")

// The server answers a share link with the panel's own page.
const PANEL_PAGES = new Set(["sharePagePrefix"])

const served = [...source.matchAll(/mux\.Handle(?:Func)?\(("[^,]*?),/g)]
  .map((m) => m[1])
  .filter((expression) => !/\bname\b/.test(expression))
  .filter((expression) => ![...PANEL_PAGES].some((name) => expression.includes(name)))
  .map((expression) => valueOf(expression).replace(/^[A-Z]+ /, ""))
  .filter((path) => path !== "/")
  .map((path) => {
    const pattern = path
      .replace(/[.$()]/g, "\\$&")
      .replace(/\{\w+\\\.\\\.\\\.\}/g, ".*")
      .replace(/\{\w+\}/g, "[^/]+")
    return { path, matches: new RegExp(`^${pattern}${path.endsWith("/") ? "" : "$"}`) }
  })

function addressesOf(file: string) {
  const parts = file
    .replace(/\.tsx$/, "")
    .split("/")
    .filter((part) => !/^\(.*\)$/.test(part) && part !== "index")
  const full = parts.map((part) => part.replace(/^\[\[?(?:\.\.\.)?\w+\]?\]$/, "x"))
  const without = parts.at(-1)?.startsWith("[[") ? [full.slice(0, -1)] : []
  return [full, ...without].map((segments) => `/${segments.join("/")}`)
}

const addresses = readdirSync(pages, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .flatMap(addressesOf)

const taken = (address: string) =>
  prefixes.find((prefix) => address.startsWith(prefix)) ??
  exact.find((path) => address === path) ??
  served.find(({ matches }) => matches.test(address))?.path

test("the server's own addresses are read from its source", () => {
  assert.ok(prefixes.includes("/status/"))
  assert.ok(exact.includes("/oauth/authorize"))
  assert.ok(served.some(({ path }) => path === "/status/{slug}/incidents/{id}"))
  assert.equal(taken("/status/incidents/x/x"), "/status/")
  assert.equal(taken("/status/monitors/x/x"), "/status/")
  assert.equal(taken("/roadmap/x/anything/below"), "/roadmap/{slug}/{rest...}")
})

test("no page of the panel lies at an address the server answers itself", () => {
  assert.ok(addresses.includes("/status"))
  assert.ok(addresses.includes("/status-pages/x/incidents/x"))
  assert.deepEqual(
    addresses.filter((address) => taken(address)),
    []
  )
})
