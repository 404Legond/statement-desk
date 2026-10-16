/** Export helpers — stub. Real CSV/XLSX/PDF/JSON will write Blob downloads only. */
export function notImplemented(format: string): never {
  throw new Error(`Export format not implemented yet: ${format}`);
}
