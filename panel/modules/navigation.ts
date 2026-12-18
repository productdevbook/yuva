import { addTransform, defineModule } from "hamur/kit"

const reads = "return prerenderedData"

// On the static preset every navigation asks for the page's _payload.json, and one without it loads the whole document again.
// No page here has data of the build, and the addresses with params have no file.
export default defineModule({
  meta: { name: "navigation" },
  setup() {
    addTransform({
      name: "no-payload-files",
      target: "client",
      filter: { id: /\/hamur\/src\/app\/data\.ts$/ },
      transform: (code) => {
        if (!code.includes(reads)) throw new Error("hamur/src/app/data.ts changed; check modules/navigation.ts")
        return code.replace(reads, "return false")
      },
    })
  },
})
