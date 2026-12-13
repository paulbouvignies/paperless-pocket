// La build « legacy » minifiée (compatible anciens Safari) a les mêmes types que pdf.mjs.
declare module "pdfjs-dist/legacy/build/pdf.min.mjs" {
  export * from "pdfjs-dist/legacy/build/pdf.mjs";
}
