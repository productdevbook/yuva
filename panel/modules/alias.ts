import { addImportHook, defineModule } from "hamur/kit"

const root = new URL("..", import.meta.url).pathname

export const sourceFile = (specifier: string) => Bun.resolveSync(specifier, root)

// Hamur refuses "@/" imports unless a hook answers them; tsconfig.json says where they lead.
export default defineModule({
  meta: { name: "alias" },
  setup() {
    addImportHook({ name: "alias", filter: { id: /^@\// }, resolve: ({ path }) => ({ path: sourceFile(path) }) })
  },
})
