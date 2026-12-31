import { CLINICAL_DISCLAIMER_TEXT } from '@/src/design-system/primitives';

export interface PdfExportOptions {
  title: string;
  subtitle?: string;
  filtersSummary?: string;
  sections: Array<{ heading: string; lines: string[] }>;
  filename: string;
  fallbackNotice?: string;
  elementToCapture?: HTMLElement | null;
}

export async function exportClinicalPdf(options: PdfExportOptions): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`AMR Nexus: ${options.title}`, margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Republic of Kenya · Ministry of Health Supervision`, margin, y);
  y += 5;
  doc.text(`Generated: ${new Date().toISOString()}`, margin, y);
  y += 5;

  if (options.subtitle) {
    doc.text(options.subtitle, margin, y);
    y += 5;
  }
  if (options.filtersSummary) {
    const filterLines = doc.splitTextToSize(`Filters: ${options.filtersSummary}`, pageWidth - margin * 2);
    doc.text(filterLines, margin, y);
    y += filterLines.length * 4.5 + 2;
  }

  if (options.fallbackNotice) {
    doc.setDrawColor(217, 119, 6);
    doc.setFillColor(255, 251, 235);
    doc.rect(margin, y, pageWidth - margin * 2, 10, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(146, 64, 14);
    doc.text(options.fallbackNotice, margin + 3, y + 6.5);
    y += 14;
  }

  // Mandatory Clinical Disclaimer Box
  doc.setDrawColor(180, 83, 9);
  doc.setFillColor(254, 243, 199);
  const disclaimerLines = doc.splitTextToSize(CLINICAL_DISCLAIMER_TEXT, pageWidth - margin * 2 - 6);
  const boxHeight = disclaimerLines.length * 4.5 + 6;
  doc.rect(margin, y, pageWidth - margin * 2, boxHeight, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(120, 53, 15);
  doc.text(disclaimerLines, margin + 3, y + 5.5);
  y += boxHeight + 7;

  doc.setTextColor(15, 23, 42);
  for (const section of options.sections) {
    if (y > 265) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(section.heading, margin, y);
    y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const line of section.lines) {
      const wrapped = doc.splitTextToSize(line, pageWidth - margin * 2);
      if (y + wrapped.length * 4.5 > 280) {
        doc.addPage();
        y = 16;
      }
      doc.text(wrapped, margin, y);
      y += wrapped.length * 4.5 + 1.5;
    }
    y += 3;
  }

  if (options.elementToCapture) {
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(options.elementToCapture, {
        scale: 1.5,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png');
      const imgWidth = pageWidth - margin * 2;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      if (y + imgHeight > 280) {
        doc.addPage();
        y = 16;
      }
      doc.addImage(imgData, 'PNG', margin, y, imgWidth, Math.min(imgHeight, 140));
    } catch {
      // Fall back to structured text sections if canvas capture is blocked
    }
  }

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}
