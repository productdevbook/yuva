import { getDocument, GlobalWorkerOptions, version } from "pdfjs-dist/legacy/build/pdf.mjs"

const base = `${window.location.origin}/pdfjs/${version}/`

GlobalWorkerOptions.workerSrc = `${base}legacy/build/pdf.worker.min.mjs`

// The panel's policy lets no WebAssembly run, so the decoders written in JavaScript stand in.
export const openPdf = (data: ArrayBuffer) =>
  getDocument({
    data: new Uint8Array(data.slice(0)),
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    useWasm: false,
  })
