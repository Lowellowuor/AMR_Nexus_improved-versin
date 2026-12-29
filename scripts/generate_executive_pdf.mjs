import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';

const ROOT = process.cwd();
const SRC_MD = path.join(ROOT, 'docs', 'EXECUTIVE_ML_AND_BACKEND_BRIEF.md');
const OUT_DOCS = path.join(ROOT, 'docs', 'AMR_Nexus_Executive_ML_Backend_Brief.pdf');
const OUT_PUBLIC = path.join(ROOT, 'public', 'downloads', 'AMR_Nexus_Executive_ML_Backend_Brief.pdf');

// Exact warm editorial palette shared with Landing, One Health & Safety pages
const COLORS = {
  pageBg: [250, 246, 242], // #FAF6F2
  ink: [36, 30, 28], // #241E1C
  secondary: [75, 65, 58], // #4B413A
  muted: [107, 97, 89], // #6B6159
  olive: [78, 105, 63], // #4E693F
  terracotta: [207, 87, 46], // #CF572E
  sand: [244, 236, 228], // #F4ECE4
  sandStrong: [239, 231, 222], // #EFE7DE
  border: [223, 213, 202], // #DFD5CA
  calloutBg: [252, 235, 214], // #FCEBD6 (matches Safety disclaimer panel)
  calloutBorder: [207, 87, 46], // #CF572E
  white: [255, 255, 255],
  logoNodePurple: [139, 114, 190], // #8B72BE
  logoNodeBlue: [59, 130, 166], // #3B82A6
  logoNodeGold: [217, 155, 56], // #D99B38
};

function stripInlineMd(text) {
  return text
    .replaceAll('**', '')
    .replaceAll('`', '')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .trim();
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => stripInlineMd(c));
}

function isSeparatorRow(line) {
  return /^\|[\s:-]+(\|[\s:-]+)+\|?$/.test(line.trim());
}

function parseMarkdown(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line || line === '---') {
      i += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push({ type: 'h1', text: stripInlineMd(line.slice(2)) });
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', text: stripInlineMd(line.slice(3)) });
      i += 1;
      continue;
    }
    if (line.startsWith('### ')) {
      blocks.push({ type: 'h3', text: stripInlineMd(line.slice(4)) });
      i += 1;
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(line);
      const alignments = lines[i + 1]
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => (c.trim().endsWith(':') && !c.trim().startsWith(':') ? 'right' : 'left'));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    if (line.startsWith('- ')) {
      const items = [];
      while (i < lines.length && lines[i].trim().startsWith('- ')) {
        items.push(stripInlineMd(lines[i].trim().slice(2)));
        i += 1;
      }
      blocks.push({ type: 'bullets', items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push({ head: stripInlineMd(cur), sub: [] });
          i += 1;
        } else if (cur.startsWith('- ')) {
          if (items.length > 0) {
            items[items.length - 1].sub.push(stripInlineMd(cur.slice(2)));
          }
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'numbered', items });
      continue;
    }

    const clean = stripInlineMd(line);
    if (
      clean.startsWith('Important Governance Boundary:') ||
      clean.startsWith('Environment Caveat:') ||
      clean.startsWith('Key Takeaway:')
    ) {
      blocks.push({ type: 'callout', text: clean });
    } else if (
      clean.startsWith('Document Version:') ||
      clean.startsWith('Date:') ||
      clean.startsWith('Status:') ||
      clean.startsWith('Clinical Readiness Flag:') ||
      clean.startsWith('Repository:') ||
      clean.startsWith('Audience:')
    ) {
      const meta = [];
      while (i < lines.length) {
        const m = lines[i].trim();
        if (!m || m === '---') break;
        const mClean = stripInlineMd(m);
        const colonIdx = mClean.indexOf(':');
        if (colonIdx > 0) {
          meta.push([mClean.slice(0, colonIdx).trim(), mClean.slice(colonIdx + 1).trim()]);
        }
        i += 1;
      }
      blocks.push({ type: 'meta', items: meta });
      continue;
    } else {
      blocks.push({ type: 'p', text: clean });
    }

    i += 1;
  }

  return blocks;
}

// Vector rendering of the exact AMR Nexus phylogenetic node logo (WelcomeBrandMark)
function drawPhylogeneticLogo(doc, x, y, sizeMm, stemRgb) {
  const s = sizeMm / 36;
  const px = (vx) => x + vx * s;
  const py = (vy) => y + vy * s;

  doc.setDrawColor(...stemRgb);
  doc.setLineWidth(Math.max(0.45, 2.1 * s));
  doc.setLineCap('round');
  doc.line(px(18), py(31), px(18), py(14));
  doc.line(px(18), py(22), px(10), py(15));
  doc.line(px(18), py(19), px(26), py(13));
  doc.line(px(18), py(14), px(13), py(8));
  doc.line(px(18), py(14), px(23), py(8));

  const nodes = [
    [10, 14.5, 2.6, COLORS.olive],
    [26, 12.5, 2.6, COLORS.terracotta],
    [12.5, 7.5, 2.3, COLORS.logoNodePurple],
    [23.5, 7.5, 2.3, COLORS.logoNodeBlue],
    [18, 13.5, 2.4, COLORS.logoNodeGold],
  ];
  for (const [cx, cy, r, color] of nodes) {
    doc.setFillColor(...color);
    doc.circle(px(cx), py(cy), r * s, 'F');
  }
}

function buildPdf() {
  const md = fs.readFileSync(SRC_MD, 'utf8');
  const blocks = parseMarkdown(md);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 16;
  const contentW = pageW - marginX * 2; // 178
  const topY = 20;
  const bottomLimit = pageH - 18;

  let y = topY;

  function paintWarmCanvas() {
    doc.setFillColor(...COLORS.pageBg);
    doc.rect(0, 0, pageW, pageH, 'F');
  }

  function newPage() {
    doc.addPage();
    paintWarmCanvas();
    y = topY;
  }

  function ensureSpace(neededMm) {
    if (y + neededMm > bottomLimit) {
      newPage();
    }
  }

  paintWarmCanvas();

  function drawCoverBanner(title) {
    doc.setFillColor(...COLORS.ink);
    doc.rect(0, 0, pageW, 42, 'F');
    doc.setFillColor(...COLORS.olive);
    doc.rect(0, 40.2, pageW, 2.0, 'F');

    // Exact sidebar logo rendered on the left of the cover banner
    drawPhylogeneticLogo(doc, marginX, 11, 18, COLORS.pageBg);

    const textX = marginX + 23;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(214, 229, 206);
    doc.text('AMR NEXUS  |  OFFICIAL EXECUTIVE TECHNICAL BRIEF', textX, 15.5);

    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(...COLORS.pageBg);
    const titleLines = doc.splitTextToSize(title.replace(/^AMR Nexus:\s*/, ''), contentW - 24);
    doc.text(titleLines, textX, 24.5);

    y = 49;
  }

  function drawMetaCard(items) {
    const lineH = 4.9;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const rows = [];
    for (const [k, v] of items) {
      const valLines = doc.splitTextToSize(v, contentW - 48);
      rows.push({ k, valLines, h: Math.max(lineH, valLines.length * 4.1 + 1) });
    }
    const cardH = rows.reduce((s, r) => s + r.h, 0) + 6;
    ensureSpace(cardH + 4);

    doc.setFillColor(...COLORS.sand);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentW, cardH, 2, 2, 'FD');

    let cy = y + 5.2;
    for (const r of rows) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLORS.olive);
      doc.text(r.k + ':', marginX + 4, cy);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.secondary);
      doc.text(r.valLines, marginX + 44, cy);
      cy += r.h;
    }
    y += cardH + 6;
  }

  function drawH2(text) {
    ensureSpace(15);
    y += 2.2;
    doc.setFillColor(...COLORS.olive);
    doc.rect(marginX, y - 3.6, 2.2, 5.4, 'F');
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...COLORS.ink);
    doc.text(text, marginX + 4.8, y + 0.4);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.line(marginX, y + 2.7, pageW - marginX, y + 2.7);
    y += 6.5;
  }

  function drawH3(text) {
    ensureSpace(10);
    y += 1.0;
    doc.setFont('times', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(text, marginX, y);
    y += 4.6;
  }

  function drawParagraph(text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(...COLORS.secondary);
    const lines = doc.splitTextToSize(text, contentW);
    const blockH = lines.length * 4.0 + 1.8;
    ensureSpace(Math.min(blockH, 22));
    for (const ln of lines) {
      ensureSpace(4.2);
      doc.text(ln, marginX, y);
      y += 4.0;
    }
    y += 1.6;
  }

  function drawCallout(text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    const lines = doc.splitTextToSize(text, contentW - 10);
    const h = lines.length * 4.1 + 6;
    ensureSpace(h + 2);

    doc.setFillColor(...COLORS.calloutBg);
    doc.setDrawColor(...COLORS.calloutBorder);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y - 2, contentW, h, 1.5, 1.5, 'FD');

    doc.setTextColor(107, 58, 20);
    let cy = y + 2.8;
    for (const ln of lines) {
      doc.text(ln, marginX + 5, cy);
      cy += 4.1;
    }
    y += h + 3;
  }

  function drawBullets(items) {
    doc.setFontSize(8.5);
    for (const item of items) {
      const lines = doc.splitTextToSize(item, contentW - 6);
      ensureSpace(lines.length * 3.9 + 1.1);
      doc.setFillColor(...COLORS.terracotta);
      doc.circle(marginX + 1.8, y - 1.1, 0.75, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.secondary);
      doc.text(lines, marginX + 5.2, y);
      y += lines.length * 3.9 + 1.0;
    }
    y += 1.0;
  }

  function drawNumbered(items) {
    doc.setFontSize(8.6);
    for (const item of items) {
      const headLines = doc.splitTextToSize(item.head, contentW - 2);
      ensureSpace(headLines.length * 4.1 + 2);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.ink);
      doc.text(headLines, marginX, y);
      y += headLines.length * 4.1 + 1;
      for (const s of item.sub) {
        const subLines = doc.splitTextToSize(s, contentW - 8);
        ensureSpace(subLines.length * 4.0 + 1);
        doc.setFillColor(...COLORS.olive);
        doc.circle(marginX + 3.2, y - 1.1, 0.65, 'F');
        doc.setTextColor(...COLORS.secondary);
        doc.text(subLines, marginX + 6.5, y);
        y += subLines.length * 4.0 + 1.1;
      }
      y += 0.8;
    }
    y += 1.5;
  }

  function computeColWidths(headers, rows) {
    const n = headers.length;
    const weights = new Array(n).fill(0).map((_, idx) => {
      let maxLen = headers[idx].length;
      for (const r of rows) {
        if ((r[idx] || '').length > maxLen) maxLen = (r[idx] || '').length;
      }
      return Math.max(8, Math.min(48, maxLen));
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    return weights.map((w) => (w / sum) * contentW);
  }

  function drawTableHeader(headers, colWidths, alignments) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const wrapped = headers.map((h, idx) => doc.splitTextToSize(h, colWidths[idx] - 3));
    const maxLines = Math.max(...wrapped.map((w) => w.length));
    const h = maxLines * 3.4 + 3.4;

    doc.setFillColor(...COLORS.ink);
    doc.rect(marginX, y, contentW, h, 'F');
    doc.setTextColor(...COLORS.pageBg);

    let cx = marginX;
    for (let c = 0; c < headers.length; c += 1) {
      const tx = alignments[c] === 'right' ? cx + colWidths[c] - 1.8 : cx + 1.8;
      doc.text(wrapped[c], tx, y + 3.9, { align: alignments[c] === 'right' ? 'right' : 'left' });
      cx += colWidths[c];
    }
    y += h;
  }

  function drawTable(headers, alignments, rows) {
    const colWidths = computeColWidths(headers, rows);
    doc.setFontSize(7.4);

    const wrappedHeader = headers.map((h, idx) => doc.splitTextToSize(h, colWidths[idx] - 3));
    const headerLines = Math.max(...wrappedHeader.map((w) => w.length));
    const headerH = headerLines * 3.4 + 3.4;

    const estTotalH =
      headerH +
      rows.reduce((sum, row) => {
        const w = headers.map((_, cIdx) => doc.splitTextToSize(row[cIdx] ?? '', colWidths[cIdx] - 3));
        return sum + Math.max(...w.map((x) => x.length)) * 3.3 + 2.5;
      }, 0);

    if (estTotalH < bottomLimit - topY && y + estTotalH > bottomLimit) {
      newPage();
    } else {
      ensureSpace(18);
    }
    drawTableHeader(headers, colWidths, alignments);

    for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
      const row = rows[rIdx];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      const wrapped = headers.map((_, cIdx) =>
        doc.splitTextToSize(row[cIdx] ?? '', colWidths[cIdx] - 3)
      );
      const maxLines = Math.max(...wrapped.map((w) => w.length));
      const rowH = maxLines * 3.3 + 2.5;

      if (y + rowH > bottomLimit) {
        newPage();
        drawTableHeader(headers, colWidths, alignments);
      }

      doc.setFillColor(...(rIdx % 2 === 1 ? COLORS.sand : COLORS.white));
      doc.rect(marginX, y, contentW, rowH, 'F');

      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.18);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      doc.setTextColor(...COLORS.secondary);
      let cx = marginX;
      for (let c = 0; c < headers.length; c += 1) {
        if (c === 0) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        const tx = alignments[c] === 'right' ? cx + colWidths[c] - 1.8 : cx + 1.8;
        doc.text(wrapped[c], tx, y + 3.6, {
          align: alignments[c] === 'right' ? 'right' : 'left',
        });
        cx += colWidths[c];
      }
      y += rowH;
    }

    y += 4.5;
  }

  for (let bi = 0; bi < blocks.length; bi += 1) {
    const b = blocks[bi];
    const next = blocks[bi + 1];
    if (b.type === 'h3' && next?.type === 'table') {
      ensureSpace(65);
    } else if (b.type === 'h3' && next?.type === 'p' && blocks[bi + 2]?.type === 'table') {
      ensureSpace(72);
    } else if (b.type === 'h2' && next?.type === 'p' && next.text.length < 180) {
      ensureSpace(48);
    }
    if (b.type === 'h1') drawCoverBanner(b.text);
    else if (b.type === 'meta') drawMetaCard(b.items);
    else if (b.type === 'h2') drawH2(b.text);
    else if (b.type === 'h3') drawH3(b.text);
    else if (b.type === 'p') drawParagraph(b.text);
    else if (b.type === 'callout') drawCallout(b.text);
    else if (b.type === 'bullets') drawBullets(b.items);
    else if (b.type === 'numbered') drawNumbered(b.items);
    else if (b.type === 'table') drawTable(b.headers, b.alignments, b.rows);
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    if (p > 1) {
      drawPhylogeneticLogo(doc, marginX, 6.2, 6, COLORS.ink);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.muted);
      doc.text('AMR NEXUS  |  EXECUTIVE TECHNICAL BRIEF (ML & BACKEND)', marginX + 8, 10.6);
      doc.setFont('helvetica', 'normal');
      doc.text('December 28, 2026', pageW - marginX, 10.6, { align: 'right' });
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.25);
      doc.line(marginX, 13.2, pageW - marginX, 13.2);
    }

    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text('AMR Nexus  |  Executive Technical Brief', marginX, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7.5, { align: 'right' });
  }

  const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
  fs.mkdirSync(path.dirname(OUT_DOCS), { recursive: true });
  fs.mkdirSync(path.dirname(OUT_PUBLIC), { recursive: true });
  fs.writeFileSync(OUT_DOCS, pdfBuffer);
  fs.writeFileSync(OUT_PUBLIC, pdfBuffer);

  console.log(`Generated ${OUT_DOCS} (${pdfBuffer.length} bytes, ${totalPages} pages)`);
  console.log(`Copied to ${OUT_PUBLIC}`);
}

buildPdf();
