export const PDF_LIMIT_BYTES = 100 * 1024 * 1024;
export const OTHER_LIMIT_BYTES = 25 * 1024 * 1024;

export type OpenKind = "pdf" | "docx" | "image" | "text";

export function classifyFile(file: File): OpenKind | null {
  const name = file.name || "";
  if (/\.pdf$/i.test(name) || file.type === "application/pdf") return "pdf";
  if (/\.docx$/i.test(name) || file.type.includes("wordprocessingml")) return "docx";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(name)) return "image";
  if (/\.(txt|md)$/i.test(name) || file.type === "text/plain" || file.type === "text/markdown") return "text";
  return null;
}

export function fileLimitMessage(file: File, kind: OpenKind) {
  const limit = kind === "pdf" ? PDF_LIMIT_BYTES : OTHER_LIMIT_BYTES;
  if (file.size <= limit) return "";
  const label = kind === "pdf" ? "100 MB" : "25 MB";
  return `This file is larger than ${label}. Choose a smaller file.`;
}
