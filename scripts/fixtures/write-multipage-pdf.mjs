import { writeFileSync } from "node:fs";

/** Multi-page booklet: full-width title, two-column body, running footer. */
export function writeMultiPagePdf(path, pageCount = 5) {
  const pageContents = [];
  for (let page = 1; page <= pageCount; page += 1) {
    const lines = [
      `BT /F1 16 Tf 72 752 Td (Booklet title page ${page}) Tj ET`,
      `BT /F1 12 Tf 72 680 Td (Page ${page} left column first sentence.) Tj ET`,
      `BT /F1 12 Tf 72 650 Td (Page ${page} left column second sentence.) Tj ET`,
      `BT /F1 12 Tf 72 620 Td (Page ${page} left column third sentence.) Tj ET`,
      `BT /F1 12 Tf 72 590 Td (Left closer. Left continues here.) Tj ET`,
      `BT /F1 12 Tf 340 680 Td (Page ${page} right column first sentence.) Tj ET`,
      `BT /F1 12 Tf 340 650 Td (Page ${page} right column second sentence.) Tj ET`,
      `BT /F1 12 Tf 340 620 Td (Page ${page} right column third sentence.) Tj ET`,
      `BT /F1 10 Tf 250 36 Td (Running footer ${page}) Tj ET`,
      `BT /F1 10 Tf 300 20 Td (${page}) Tj ET`,
    ];
    pageContents.push(lines.join("\n"));
  }

  const objects = [];
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
  const kids = pageContents.map((_, index) => `${3 + index * 2} 0 R`).join(" ");
  objects.push(`2 0 obj << /Type /Pages /Kids [${kids}] /Count ${pageContents.length} >> endobj\n`);
  pageContents.forEach((content, index) => {
    const pageObj = 3 + index * 2;
    const contentObj = pageObj + 1;
    objects.push(
      `${pageObj} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${3 + pageContents.length * 2} 0 R >> >> >> endobj\n`,
    );
    objects.push(`${contentObj} 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`);
  });
  const fontObj = 3 + pageContents.length * 2;
  objects.push(`${fontObj} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n`);

  let buf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(buf.length);
    buf += obj;
  }
  const xref = buf.length;
  buf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets.slice(1)) buf += `${String(off).padStart(10, "0")} 00000 n \n`;
  buf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  writeFileSync(path, buf);
}
