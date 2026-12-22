import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const registry = join(import.meta.dir, "../../shadcn/registry/yuva")

async function uiStub(path: string): Promise<string> {
  const names = new Set<string>()
  const folder = join(registry, "components")
  for (const name of await readdir(folder)) {
    const source = await Bun.file(join(folder, name)).text()
    for (const [, list, from] of source.matchAll(/import \{([^}]*)\} from "([^"]+)"/g))
      if (from === path) for (const item of list!.split(",")) if (item.trim()) names.add(item.trim())
  }
  const lines = [
    'import { createElement } from "react"',
    "const stub = (tag) => ({ variant, size, ...props }) => createElement(tag, props)",
  ]
  for (const name of names) {
    if (name.startsWith("type ")) continue
    const tag = name.endsWith("Textarea")
      ? "textarea"
      : name === "Input"
        ? "input"
        : /Button$|Action$/.test(name)
          ? "button"
          : "div"
    lines.push(name.startsWith("use") ? `export const ${name} = () => ({})` : `export const ${name} = stub("${tag}")`)
  }
  return lines.join("\n")
}

export async function registryModule(entry: string): Promise<any> {
  const outdir = await mkdtemp(join(tmpdir(), "yuva-registry-"))
  try {
    const built = await Bun.build({
      entrypoints: [join(registry, entry)],
      outdir,
      target: "bun",
      plugins: [
        {
          name: "registry",
          setup(build) {
            build.onResolve({ filter: /^react(\/.*)?$/ }, ({ path }) => ({
              path: Bun.resolveSync(path, import.meta.dir),
              external: true,
            }))
            build.onResolve({ filter: /^useyuva$/ }, () => ({
              path: join(import.meta.dir, "../src/index.ts"),
              external: true,
            }))
            build.onResolve({ filter: /^(@\/components\/ui\/.*|@\/lib\/utils|lucide-react)$/ }, ({ path }) => ({
              path,
              namespace: "stub",
            }))
            build.onResolve({ filter: /^@\/(lib|hooks|components\/yuva-)/ }, async ({ path }) => {
              const file = join(registry, path.slice(2))
              return { path: (await Bun.file(`${file}.tsx`).exists()) ? `${file}.tsx` : `${file}.ts` }
            })
            build.onLoad({ filter: /.*/, namespace: "stub" }, async ({ path }) => ({
              contents:
                path === "@/lib/utils"
                  ? 'export const cn = (...names) => names.filter(Boolean).join(" ")'
                  : await uiStub(path),
              loader: "js",
            }))
          },
        },
      ],
    })
    return await import(built.outputs[0]!.path)
  } finally {
    await rm(outdir, { recursive: true })
  }
}
