import { addTransform, defineModule } from "hamur/kit"

// Bun's CSS parser refuses a function before "/" in an @supports declaration; two strings ask the browser the same.
export default defineModule({
  meta: { name: "css" },
  setup() {
    addTransform({
      name: "supports-alt-text",
      enforce: "post",
      filter: { id: /\/src\/index\.css$/ },
      transform: (code) =>
        code.replace(/@supports \(content:\s*counter\(line\) \/ ''\)/g, '@supports (content: "" / "")'),
    })
  },
})
