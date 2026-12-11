/**
 * The `pdfsmith/html` entry point: the reader of HTML. It gives the input of a render, and it
 * does not load the render. So a program can read HTML in one place and render in another one.
 */
export { readHTML } from './readHTML';
export type { ReadHTMLOptions } from './readHTML';
