import { defineModule, emitPublicAsset } from "hamur/kit"

const files = ["en/data.json", "en/messages.json"]

export default defineModule({
  meta: { name: "emojibase" },
  async setup() {
    for (const file of files) {
      const source = Bun.file(new URL(`../node_modules/emojibase-data/${file}`, import.meta.url))
      emitPublicAsset(`/emojibase/${file}`, await source.text())
    }
  },
})
