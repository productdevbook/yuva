import fs from "node:fs"
import { addWatchFile, defineModule } from "hamur/kit"
import { afterParse } from "../src/lib/markdown"

export default defineModule({
  meta: { name: "docs" },
  setup(_, hamur) {
    hamur.hooks.hook("content:file:afterParse", afterParse)
    for (const file of fs.globSync("../docs/{,??/}*.md")) addWatchFile(file)
  },
})
