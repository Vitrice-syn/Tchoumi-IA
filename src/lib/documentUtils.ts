import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import mammoth from 'mammoth';

export interface DocumentTableData {
  headers: string[];
  rows: string[][];
}

export interface DocumentSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: DocumentTableData;
}

export interface DocumentPayload {
  format?: 'pdf' | 'word' | 'docx';
  statusBadge?: string;
  intro?: string;
  title: string;
  subtitle?: string;
  meta?: string;
  author?: string;
  outlineTitle?: string;
  outline?: string[];
  accentColor?: string;
  fontTheme?: 'sans' | 'serif';
  sections: DocumentSection[];
}

function sanitizePdfText(input: string): string {
  return String(input || '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/\u20AC/g, 'EUR')
    .replace(/\u00A0/g, ' ')
    // Strip unsupported emojis / non-Latin1 glyphs cleanly while preserving French accents
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

function hexToRgb(hex?: string): [number, number, number] {
  const clean = String(hex || '#1d4ed8').replace('#', '');
  if (clean.length !== 6) return [29, 78, 216];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [29, 78, 216];
  return [r, g, b];
}

export function normalizeDocumentPayload(raw: Partial<DocumentPayload>): DocumentPayload {
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  const sections: DocumentSection[] = rawSections.map((sec, idx) => ({
    id: String(sec?.id || `sec_${idx + 1}`),
    heading: String(sec?.heading || `Section ${idx + 1}`),
    paragraphs: Array.isArray(sec?.paragraphs)
      ? sec.paragraphs.map((p) => String(p))
      : sec && typeof (sec as any).content === 'string'
        ? String((sec as any).content)
            .split(/\n{2,}/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    bullets: Array.isArray(sec?.bullets) ? sec.bullets.map((b) => String(b)) : [],
    table:
      sec?.table && Array.isArray(sec.table.headers) && Array.isArray(sec.table.rows)
        ? {
            headers: sec.table.headers.map((h) => String(h)),
            rows: sec.table.rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c)) : [])),
          }
        : undefined,
  }));

  if (sections.length === 0 && raw.outline && raw.outline.length > 0) {
    raw.outline.forEach((item, idx) => {
      sections.push({
        id: `sec_${idx + 1}`,
        heading: item,
        paragraphs: ['Contenu à compléter ou modifier directement dans Tchoumi IA.'],
        bullets: [],
      });
    });
  }

  return {
    format: raw.format === 'word' || raw.format === 'docx' ? raw.format : 'pdf',
    statusBadge: raw.statusBadge,
    intro: raw.intro,
    title: String(raw.title || 'Document Tchoumi IA'),
    subtitle: raw.subtitle ? String(raw.subtitle) : '',
    meta: raw.meta ? String(raw.meta) : '',
    author: raw.author ? String(raw.author) : 'Tchoumi IA Studio',
    outlineTitle: raw.outlineTitle ? String(raw.outlineTitle) : 'Au programme :',
    outline: Array.isArray(raw.outline) ? raw.outline.map((o) => String(o)) : [],
    accentColor: raw.accentColor || '#2563eb',
    fontTheme: raw.fontTheme === 'serif' ? 'serif' : 'sans',
    sections,
  };
}

function repairAndParseJson(snippet: string): any | null {
  const tryStrict = (s: string) => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };

  const cleaned = snippet.replace(/,\s*([}\]])/g, '$1');
  const direct = tryStrict(cleaned);
  if (direct) return direct;

  // Compute unclosed string and bracket stack
  let inString = false;
  let escaped = false;
  const stack: string[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if ((ch === '}' || ch === ']') && stack.length > 0) {
        stack.pop();
      }
    }
  }

  let candidate = cleaned;
  if (inString) {
    if (escaped) candidate = candidate.slice(0, -1);
    candidate += '"';
  }

  // Strip dangling object key without colon/value or trailing colon/comma
  candidate = candidate
    .replace(/,\s*"[^"]*"\s*:?\s*$/s, '')
    .replace(/,\s*$/s, '')
    .replace(/:\s*$/s, ': null')
    .replace(/,\s*([}\]])/g, '$1');

  const closed = candidate + [...stack].reverse().join('');
  return tryStrict(closed);
}

export function tryParseDocumentJson(
  rawCode: string,
  fallbackFormat?: 'pdf' | 'word'
): Partial<DocumentPayload> | null {
  const raw = String(rawCode || '').trim();
  const startIdx = raw.indexOf('{');
  if (startIdx === -1) return null;

  let slice = raw.slice(startIdx);
  // Try full parse or direct auto-closure first
  let parsed = repairAndParseJson(slice);

  // If truncated at an awkward boundary (e.g., partial key/number), trim backwards line by line
  if (!parsed) {
    const lines = slice.split('\n');
    for (let drop = 1; drop <= Math.min(25, lines.length - 1); drop++) {
      const attemptSlice = lines.slice(0, lines.length - drop).join('\n');
      parsed = repairAndParseJson(attemptSlice);
      if (parsed) break;
    }
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.title) {
    return null;
  }

  // Clean up any half-truncated last section if needed
  if (Array.isArray(parsed.sections)) {
    parsed.sections = parsed.sections.filter(
      (sec: any) =>
        sec &&
        typeof sec === 'object' &&
        (Boolean(sec.heading) ||
          (Array.isArray(sec.paragraphs) && sec.paragraphs.length > 0) ||
          (Array.isArray(sec.bullets) && sec.bullets.length > 0))
    );
  }

  if (!parsed.format && fallbackFormat) {
    parsed.format = fallbackFormat;
  }

  return parsed as Partial<DocumentPayload>;
}

export function exportDocumentToPDF(docData: DocumentPayload): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxTextWidth = pageWidth - marginX * 2;
  const [ar, ag, ab] = hexToRgb(docData.accentColor);
  const fontFamily = docData.fontTheme === 'serif' ? 'times' : 'helvetica';

  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 20;
    }
  };

  // Top accent bar
  doc.setFillColor(ar, ag, ab);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Author / Kicker
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(ar, ag, ab);
  doc.text(sanitizePdfText((docData.author || 'Tchoumi IA Studio').toUpperCase()), marginX, y);
  y += 7;

  // Main Title
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(sanitizePdfText(docData.title), maxTextWidth);
  titleLines.forEach((line: string) => {
    ensureSpace(9);
    doc.text(line, marginX, y);
    y += 8.5;
  });

  // Subtitle
  if (docData.subtitle) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(11.5);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(sanitizePdfText(docData.subtitle), maxTextWidth);
    subLines.forEach((line: string) => {
      ensureSpace(6);
      doc.text(line, marginX, y);
      y += 5.8;
    });
  }

  // Divider
  y += 2;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  // Optional Outline Card
  if (docData.outline && docData.outline.length > 0) {
    const boxLines = docData.outline.slice(0, 10);
    const estimatedBoxH = 12 + boxLines.length * 6;
    ensureSpace(estimatedBoxH + 4);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, maxTextWidth, estimatedBoxH, 2.5, 2.5, 'FD');

    let oy = y + 7;
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(ar, ag, ab);
    doc.text(sanitizePdfText(docData.outlineTitle || 'Sommaire :'), marginX + 5, oy);
    oy += 6;

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    boxLines.forEach((item) => {
      const wrapped = doc.splitTextToSize(`- ${sanitizePdfText(item)}`, maxTextWidth - 12);
      doc.text(wrapped[0] || '', marginX + 5, oy);
      oy += 5.5;
    });
    y += estimatedBoxH + 8;
  }

  // Sections
  docData.sections.forEach((section, sIdx) => {
    ensureSpace(18);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(ar, ag, ab);
    const headingText = sanitizePdfText(`${sIdx + 1}. ${section.heading}`);
    const hLines = doc.splitTextToSize(headingText, maxTextWidth);
    hLines.forEach((line: string) => {
      ensureSpace(8);
      doc.text(line, marginX, y);
      y += 6.5;
    });

    y += 1.5;

    // Paragraphs
    section.paragraphs.forEach((para) => {
      const cleanPara = sanitizePdfText(para);
      if (!cleanPara) return;
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      const pLines = doc.splitTextToSize(cleanPara, maxTextWidth);
      pLines.forEach((line: string) => {
        ensureSpace(6);
        doc.text(line, marginX, y);
        y += 5.4;
      });
      y += 2.5;
    });

    // Bullets
    if (section.bullets && section.bullets.length > 0) {
      section.bullets.forEach((bullet) => {
        const cleanBullet = sanitizePdfText(bullet);
        if (!cleanBullet) return;
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(10.2);
        doc.setTextColor(30, 41, 59);
        const bLines = doc.splitTextToSize(cleanBullet, maxTextWidth - 8);
        bLines.forEach((line: string, li: number) => {
          ensureSpace(6);
          if (li === 0) {
            doc.setFillColor(ar, ag, ab);
            doc.circle(marginX + 2, y - 1.2, 0.9, 'F');
          }
          doc.text(line, marginX + 6, y);
          y += 5.2;
        });
        y += 1;
      });
      y += 2;
    }

    // Table
    if (section.table && section.table.headers.length > 0) {
      const colCount = section.table.headers.length;
      const colW = maxTextWidth / colCount;
      const rowH = 8;

      ensureSpace(rowH * 2 + 4);
      doc.setFillColor(ar, ag, ab);
      doc.rect(marginX, y, maxTextWidth, rowH, 'F');
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);

      section.table.headers.forEach((hdr, ci) => {
        const cellTxt = sanitizePdfText(hdr).slice(0, 26);
        doc.text(cellTxt, marginX + ci * colW + 2.5, y + 5.4);
      });
      y += rowH;

      section.table.rows.forEach((row, ri) => {
        ensureSpace(rowH + 2);
        if (ri % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(marginX, y, maxTextWidth, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, y, maxTextWidth, rowH, 'S');
        doc.setFont(fontFamily, 'normal');
        doc.setFontSize(9);
        doc.setTextColor(30, 41, 59);
        for (let ci = 0; ci < colCount; ci++) {
          const val = sanitizePdfText(row[ci] || '').slice(0, 28);
          doc.text(val, marginX + ci * colW + 2.5, y + 5.4);
        }
        y += rowH;
      });
      y += 5;
    }

    y += 4;
  });

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      sanitizePdfText(`Genere avec Tchoumi IA Studio`),
      marginX,
      pageHeight - 10
    );
    doc.text(
      `Page ${p} / ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 10,
      { align: 'right' }
    );
  }

  const slug = sanitizePdfText(docData.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 45);
  doc.save(`${slug || 'document_tchoumi'}.pdf`);
}

export async function exportDocumentToDOCX(docData: DocumentPayload): Promise<void> {
  const accentHex = String(docData.accentColor || '#1d4ed8').replace('#', '') || '1d4ed8';
  const children: Array<Paragraph | Table> = [];

  // Kicker / Author
  if (docData.author) {
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: docData.author.toUpperCase(),
            bold: true,
            size: 18,
            color: accentHex,
          }),
        ],
      })
    );
  }

  // Document Title
  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: docData.title,
          bold: true,
          size: 44,
          color: '0f172a',
        }),
      ],
    })
  );

  // Subtitle
  if (docData.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 240 },
        children: [
          new TextRun({
            text: docData.subtitle,
            italics: true,
            size: 24,
            color: '475569',
          }),
        ],
      })
    );
  }

  // Outline summary
  if (docData.outline && docData.outline.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 100 },
        children: [
          new TextRun({
            text: docData.outlineTitle || 'Au programme :',
            bold: true,
            size: 24,
            color: accentHex,
          }),
        ],
      })
    );
    docData.outline.forEach((item) => {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [new TextRun({ text: item, size: 22, color: '1e293b' })],
        })
      );
    });
  }

  // Sections
  docData.sections.forEach((sec, idx) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 320, after: 120 },
        children: [
          new TextRun({
            text: `${idx + 1}. ${sec.heading}`,
            bold: true,
            size: 30,
            color: accentHex,
          }),
        ],
      })
    );

    sec.paragraphs.forEach((para) => {
      if (!para.trim()) return;
      children.push(
        new Paragraph({
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: para,
              size: 22,
              color: '1e293b',
            }),
          ],
        })
      );
    });

    if (sec.bullets && sec.bullets.length > 0) {
      sec.bullets.forEach((b) => {
        if (!b.trim()) return;
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 80 },
            children: [new TextRun({ text: b, size: 22, color: '1e293b' })],
          })
        );
      });
    }

    if (sec.table && sec.table.headers.length > 0) {
      const tableRows: TableRow[] = [];

      tableRows.push(
        new TableRow({
          children: sec.table.headers.map(
            (hdr) =>
              new TableCell({
                shading: { type: ShadingType.SOLID, color: accentHex, fill: accentHex },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: hdr, bold: true, color: 'ffffff', size: 20 })],
                  }),
                ],
              })
          ),
        })
      );

      sec.table.rows.forEach((row) => {
        tableRows.push(
          new TableRow({
            children: sec.table!.headers.map(
              (_, ci) =>
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 1, color: 'cbd5e1' },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'cbd5e1' },
                    left: { style: BorderStyle.SINGLE, size: 1, color: 'cbd5e1' },
                    right: { style: BorderStyle.SINGLE, size: 1, color: 'cbd5e1' },
                  },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: row[ci] || '', size: 20, color: '1e293b' })],
                    }),
                  ],
                })
            ),
          })
        );
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        })
      );
      children.push(new Paragraph({ text: '' }));
    }
  });

  const wordDoc = new Document({
    sections: [
      {
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: 'Tchoumi IA Studio  ·  Page ', size: 18, color: '94a3b8' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '94a3b8' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(wordDoc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = sanitizePdfText(docData.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 45);
  link.href = url;
  link.download = `${slug || 'document_tchoumi'}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function parseDocxArrayBuffer(
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<{ payload: DocumentPayload; rawText: string }> {
  const [htmlRes, textRes] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer }),
    mammoth.extractRawText({ arrayBuffer }),
  ]);

  const rawText = (textRes.value || '').trim();
  const parser = new DOMParser();
  const parsedHtml = parser.parseFromString(htmlRes.value || '', 'text/html');
  const bodyNodes = Array.from(parsedHtml.body.children);

  let docTitle = fileName.replace(/\.(docx?|txt)$/i, '');
  const sections: DocumentSection[] = [];
  let currentSection: DocumentSection | null = null;

  const ensureSection = (fallbackHeading = 'Contenu du document') => {
    if (!currentSection) {
      currentSection = {
        id: `sec_${sections.length + 1}`,
        heading: fallbackHeading,
        paragraphs: [],
        bullets: [],
      };
      sections.push(currentSection);
    }
    return currentSection;
  };

  bodyNodes.forEach((node, idx) => {
    const tag = node.tagName.toLowerCase();
    const text = (node.textContent || '').trim();
    if (!text && tag !== 'table') return;

    if (tag === 'h1' && idx === 0 && text.length <= 120) {
      docTitle = text;
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      currentSection = {
        id: `sec_${sections.length + 1}`,
        heading: text,
        paragraphs: [],
        bullets: [],
      };
      sections.push(currentSection);
    } else if (tag === 'ul' || tag === 'ol') {
      const sec = ensureSection();
      const items = Array.from(node.querySelectorAll('li'))
        .map((li) => (li.textContent || '').trim())
        .filter(Boolean);
      sec.bullets = [...(sec.bullets || []), ...items];
    } else if (tag === 'table') {
      const trs = Array.from(node.querySelectorAll('tr'));
      if (trs.length > 0) {
        const headers = Array.from(trs[0].querySelectorAll('th,td')).map((c) =>
          (c.textContent || '').trim()
        );
        const rows = trs.slice(1).map((tr) =>
          Array.from(tr.querySelectorAll('th,td')).map((c) => (c.textContent || '').trim())
        );
        const sec = ensureSection();
        sec.table = { headers, rows };
      }
    } else if (text) {
      const sec = ensureSection();
      sec.paragraphs.push(text);
    }
  });

  if (sections.length === 0 && rawText) {
    sections.push({
      id: 'sec_1',
      heading: 'Document importé',
      paragraphs: rawText.split(/\n{2,}/).filter(Boolean),
      bullets: [],
    });
  }

  return {
    rawText,
    payload: {
      format: 'word',
      statusBadge: 'Word ouvert dans Tchoumi IA',
      title: docTitle,
      meta: `Word (.docx) · ${sections.length} section${sections.length > 1 ? 's' : ''}`,
      author: 'Document importé',
      outline: sections.map((s) => s.heading).slice(0, 8),
      accentColor: '#2563eb',
      sections,
    },
  };
}

export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const b64 = dataUrl.slice(commaIdx + 1);
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
