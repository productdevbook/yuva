import { addTransform, defineModule } from "hamur/kit"

const app = RegExp.escape(new URL("../app/", import.meta.url).pathname)

// The build renders each page's shell on a server and loads the page's code there, which reads window as it loads.
export default defineModule({
  meta: { name: "browser" },
  setup() {
    addTransform({
      name: "browser-only",
      target: "server",
      enforce: "pre",
      filter: { id: new RegExp(`^${app}(?:app|pages/.+)\\.tsx$`) },
      transform: () => ({ code: "export default () => null", loader: "js" }),
    })
  },
})
