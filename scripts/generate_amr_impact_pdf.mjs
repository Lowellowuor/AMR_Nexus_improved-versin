import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';

const ROOT = process.cwd();
const OUT_DOCS = path.join(ROOT, 'docs', 'AMR_Nexus_Problem_Solution_Impact_Brief.pdf');

// Exact warm editorial palette shared with Landing, One Health, Safety & Technical Brief
const C = {
  pageBg: [250, 246, 242], // #FAF6F2
  ink: [36, 30, 28], // #241E1C
  secondary: [75, 65, 58], // #4B413A
  muted: [107, 97, 89], // #6B6159
  olive: [78, 105, 63], // #4E693F
  oliveTint: [232, 239, 227], // #E8EFE3
  terracotta: [207, 87, 46], // #CF572E
  sand: [244, 236, 228], // #F4ECE4
  sandStrong: [235, 225, 214], // #EBE1D6
  border: [223, 213, 202], // #DFD5CA
  calloutBg: [252, 235, 214], // #FCEBD6
  white: [255, 255, 255],
  logoPurple: [139, 114, 190], // #8B72BE
  logoBlue: [59, 130, 166], // #3B82A6
  logoGold: [217, 155, 56], // #D99B38
};

// Exact vector rendering of WelcomeBrandMark
function drawPhylogeneticLogo(doc, x, y, sizeMm, stemRgb) {
  const s = sizeMm / 36;
  const px = (vx) => x + vx * s;
  const py = (vy) => y + vy * s;

  doc.setDrawColor(...stemRgb);
  doc.setLineWidth(Math.max(0.42, 2.1 * s));
  doc.setLineCap('round');
  doc.line(px(18), py(31), px(18), py(14));
  doc.line(px(18), py(22), px(10), py(15));
  doc.line(px(18), py(19), px(26), py(13));
  doc.line(px(18), py(14), px(13), py(8));
  doc.line(px(18), py(14), px(23), py(8));

  const nodes = [
    [10, 14.5, 2.6, C.olive],
    [26, 12.5, 2.6, C.terracotta],
    [12.5, 7.5, 2.3, C.logoPurple],
    [23.5, 7.5, 2.3, C.logoBlue],
    [18, 13.5, 2.4, C.logoGold],
  ];
  for (const [cx, cy, r, color] of nodes) {
    doc.setFillColor(...color);
    doc.circle(px(cx), py(cy), r * s, 'F');
  }
}

function paintPageCanvas(doc, pageW, pageH) {
  doc.setFillColor(...C.pageBg);
  doc.rect(0, 0, pageW, pageH, 'F');
}

function drawFooter(doc, pageW, pageH, marginX, pageNum, totalPages) {
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.25);
  doc.line(marginX, pageH - 13, pageW - marginX, pageH - 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.muted);
  doc.text('AMR Nexus  |  Executive Impact Brief', marginX, pageH - 8.5);
  doc.text(`Page ${pageNum} of ${totalPages}`, pageW - marginX, pageH - 8.5, { align: 'right' });
}

function drawRunningHeader(doc, pageW, marginX) {
  drawPhylogeneticLogo(doc, marginX, 7.3, 6.2, C.ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...C.ink);
  doc.text('AMR NEXUS  |  EXECUTIVE IMPACT BRIEF', marginX + 8.5, 11.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...C.muted);
  doc.text('December 29, 2026', pageW - marginX, 11.4, { align: 'right' });

  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.line(marginX, 15.2, pageW - marginX, 15.2);
}

function drawSectionHeading(doc, x, y, text) {
  doc.setFillColor(...C.olive);
  doc.rect(x, y - 4.3, 2.3, 5.2, 'F');
  doc.setFont('times', 'bold');
  doc.setFontSize(13.2);
  doc.setTextColor(...C.ink);
  doc.text(text, x + 5, y);
  return y + 5.8;
}

function buildPdf() {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const marginX = 16;
  const contentW = pageW - marginX * 2; // 178

  // =====================================================================
  // PAGE 1
  // =====================================================================
  paintPageCanvas(doc, pageW, pageH);

  // Dark editorial hero banner with olive bottom rule
  const bannerH = 40;
  doc.setFillColor(...C.ink);
  doc.rect(0, 0, pageW, bannerH, 'F');
  doc.setFillColor(...C.olive);
  doc.rect(0, bannerH, pageW, 2.2, 'F');

  drawPhylogeneticLogo(doc, marginX, 10.5, 18.5, C.pageBg);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...C.sandStrong);
  doc.text('AMR NEXUS  |  EXECUTIVE SUMMARY FOR PARTNERS & LEADERSHIP', marginX + 23.5, 14.5);

  doc.setFont('times', 'bold');
  doc.setFontSize(21.5);
  doc.setTextColor(...C.pageBg);
  doc.text('Solving the AMR Information Gap', marginX + 23.5, 24.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(218, 210, 200);
  doc.text(
    'What AMR Nexus solves today, the impact it brings, and how safe hospital piloting works.',
    marginX + 23.5,
    31.5,
    { maxWidth: contentW - 23.5 }
  );

  let y = bannerH + 7.5;

  // Compact metadata strip with explicit non-overlapping widths
  const metaH = 14.5;
  doc.setFillColor(...C.sand);
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, metaH, 2.0, 2.0, 'FD');

  const metaCols = [
    { label: 'AUDIENCE', value: 'Hospitals & County Teams', w: 46 },
    { label: 'SCOPE', value: 'One Health AMR Surveillance', w: 48 },
    { label: 'MODEL POSTURE', value: 'Shadow Mode (clinical_ready: false)', w: 54 },
    { label: 'DATE', value: 'Dec 29, 2026', w: 30 },
  ];
  let mx = marginX;
  metaCols.forEach((m, idx) => {
    if (idx > 0) {
      doc.setDrawColor(...C.border);
      doc.line(mx, y + 3, mx, y + metaH - 3);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...C.olive);
    doc.text(m.label, mx + 3.5, y + 5.3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...C.ink);
    doc.text(m.value, mx + 3.5, y + 10.2);
    mx += m.w;
  });

  y += metaH + 7.5;

  // Section 1: Core Value Statement
  y = drawSectionHeading(doc, marginX, y, '1. The Core Problem & Executive Answer');

  const quoteText =
    'AMR Nexus turns slow, fragmented microbiology reporting into clean, standardized, privacy-safe surveillance, outbreak alerts, and county-level One Health maps. It does not replace microbiology labs or invent new antibiotics; it removes the information, standardization, and early-warning bottlenecks that make antimicrobial resistance harder to control.';
  doc.setFont('times', 'italic');
  doc.setFontSize(9.8);
  const quoteLines = doc.splitTextToSize(quoteText, contentW - 14);
  const quoteH = quoteLines.length * 4.45 + 7.5;

  doc.setFillColor(...C.oliveTint);
  doc.setDrawColor(...C.olive);
  doc.setLineWidth(0.32);
  doc.rect(marginX, y, contentW, quoteH, 'FD');
  doc.setFillColor(...C.olive);
  doc.rect(marginX, y, 2.2, quoteH, 'F');

  doc.setTextColor(...C.ink);
  doc.text(quoteLines, marginX + 6.5, y + 5.9);
  y += quoteH + 7.5;

  // Section 2: Five AMR Problems Solved
  y = drawSectionHeading(doc, marginX, y, '2. Five AMR Challenges Solved by the Platform');

  const problems = [
    {
      num: '01',
      title: 'Slow Outbreak Detection',
      problem: 'Rising resistance spotted months late in spreadsheets.',
      solution: 'Space-time cluster detection, trend analytics, and SMTP/webhook alerts flag emerging anomalies early.',
    },
    {
      num: '02',
      title: 'Blind Empiric Prescribing',
      problem: 'Lab AST takes days, leaving early care without signals.',
      solution: 'Pre-AST MDR & WISCA predictions run silently in shadow mode with 90% conformal uncertainty abstention.',
    },
    {
      num: '03',
      title: 'Reporting Errors Skewing Data',
      problem: 'Impossible results corrupt hospital antibiograms.',
      solution: 'Deterministic CLSI M100 checks and strict WHONET/HL7 FHIR validation enforce accuracy at data entry.',
    },
    {
      num: '04',
      title: 'Disconnected One Health Silos',
      problem: 'Human, animal, and water data rarely connect safely.',
      solution: 'Unifies all three sectors on one platform and 47-county Kenya map without mixing domain cut-offs.',
    },
    {
      num: '05',
      title: 'Lost Data at Remote Sites',
      problem: 'Outages and shared tablets cause missing records.',
      solution: 'AES-GCM encrypted offline queueing and optimistic concurrency (409 checks) protect every update.',
    },
  ];

  // Table header
  const colNum = 10;
  const colChallenge = 62;
  const colSol = contentW - colNum - colChallenge;
  const hdrH = 7.4;

  doc.setFillColor(...C.ink);
  doc.rect(marginX, y, contentW, hdrH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.pageBg);
  doc.text('#', marginX + 3.2, y + 4.9);
  doc.text('AMR Challenge', marginX + colNum + 2.5, y + 4.9);
  doc.text('Implemented Solution in AMR Nexus', marginX + colNum + colChallenge + 2.5, y + 4.9);
  y += hdrH;

  problems.forEach((row, idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    const titleLines = doc.splitTextToSize(row.title, colChallenge - 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    const probLines = doc.splitTextToSize(row.problem, colChallenge - 5.5);
    doc.setFontSize(7.6);
    const solLines = doc.splitTextToSize(row.solution, colSol - 7);

    const leftH = titleLines.length * 3.5 + probLines.length * 3.15 + 1.0;
    const rightH = solLines.length * 3.55;
    const rowH = Math.max(leftH, rightH) + 5.2;

    doc.setFillColor(...(idx % 2 === 0 ? C.white : C.sand));
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.22);
    doc.rect(marginX, y, contentW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...C.terracotta);
    doc.text(row.num, marginX + 2.8, y + 5.0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...C.ink);
    doc.text(titleLines, marginX + colNum + 2.5, y + 4.8);

    const probY = y + 4.8 + titleLines.length * 3.5 + 0.3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...C.muted);
    doc.text(probLines, marginX + colNum + 2.5, probY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...C.secondary);
    doc.text(solLines, marginX + colNum + colChallenge + 2.5, y + 5.0);

    y += rowH;
  });

  y += 8;

  // Section 3: At-a-Glance Stakeholder Impact (2x2 clean cards)
  y = drawSectionHeading(doc, marginX, y, '3. Measurable Impact Across Key Stakeholders');

  const cardGap = 5.0;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 30.0;

  const cards = [
    {
      tag: 'PATIENTS (POST-VALIDATION)',
      tagColor: C.terracotta,
      title: 'Safer, Faster Treatment Pathways',
      body: 'Supports better empiric antibiotic choice, earlier detection of rising resistance, and fewer avoidable treatment failures once locally calibrated and approved.',
    },
    {
      tag: 'CLINICIANS & PHARMACISTS',
      tagColor: C.olive,
      title: 'Local Evidence Over Guesswork',
      body: 'Delivers current cumulative facility antibiograms and intrinsic resistance safety flags instead of relying on outdated textbook or foreign resistance rates.',
    },
    {
      tag: 'LABS & COUNTY TEAMS',
      tagColor: C.logoBlue,
      title: 'Cleaner Data & Faster Action',
      body: 'Reduces manual spreadsheet cleaning, enables WHONET/FHIR exchange, and visualizes trends across all 47 Kenyan counties with small-cell privacy suppression.',
    },
    {
      tag: 'STEWARDSHIP & POLICY',
      tagColor: C.logoPurple,
      title: 'Targeted Intervention Planning',
      body: 'Reveals which antibiotics remain effective, where resistance is accelerating, and where infection prevention, diagnostics, and funding matter most.',
    },
  ];

  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = marginX + col * (cardW + cardGap);
    const cy = y + row * (cardH + cardGap);

    doc.setFillColor(...C.white);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.28);
    doc.rect(cx, cy, cardW, cardH, 'FD');

    doc.setFillColor(...c.tagColor);
    doc.rect(cx, cy, cardW, 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...c.tagColor);
    doc.text(c.tag, cx + 4.5, cy + 7.0);

    doc.setFont('times', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(...C.ink);
    doc.text(c.title, cx + 4.5, cy + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...C.secondary);
    const bodyLines = doc.splitTextToSize(c.body, cardW - 9);
    doc.text(bodyLines, cx + 4.5, cy + 17.0, { lineHeightFactor: 1.35 });
  });

  drawFooter(doc, pageW, pageH, marginX, 1, 2);

  // =====================================================================
  // PAGE 2
  // =====================================================================
  doc.addPage();
  paintPageCanvas(doc, pageW, pageH);
  drawRunningHeader(doc, pageW, marginX);

  y = 26;

  // Section 4: How Shadow-Mode Hospital Piloting Works
  y = drawSectionHeading(doc, marginX, y, '4. How Shadow-Mode Piloting Protects Patients');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...C.secondary);
  const shadowIntro =
    'During a hospital test pilot, the machine learning model runs silently alongside normal workflows. Clinical care stays unchanged while your team gathers verified local evidence.';
  const shadowIntroLines = doc.splitTextToSize(shadowIntro, contentW);
  doc.text(shadowIntroLines, marginX, y);
  y += shadowIntroLines.length * 4.3 + 4;

  // 3-step horizontal flow cards
  const stepGap = 5;
  const stepW = (contentW - stepGap * 2) / 3;
  const stepH = 39;

  const steps = [
    {
      badge: 'STEP 1',
      title: 'Routine Care Continues',
      accent: C.olive,
      body: 'Hospital staff submit anonymized specimen details and record finalized microbiology AST results as normal. CLSI M100 rule checks stay active.',
    },
    {
      badge: 'STEP 2',
      title: 'Silent Background Scoring',
      accent: C.logoGold,
      body: 'The baseline model (clinical_ready: false) logs its pre-AST prediction internally without showing scores for dosing or altering prescriptions.',
    },
    {
      badge: 'STEP 3',
      title: 'Evaluate & Recalibrate',
      accent: C.terracotta,
      body: 'After 12 weeks, paired predictions are compared against actual lab results to measure accuracy, drift, and abstention before seeking pilot approval.',
    },
  ];

  steps.forEach((s, idx) => {
    const sx = marginX + idx * (stepW + stepGap);
    doc.setFillColor(...C.sand);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(sx, y, stepW, stepH, 2.5, 2.5, 'FD');

    doc.setFillColor(...s.accent);
    doc.rect(sx, y, stepW, 1.9, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...s.accent);
    doc.text(s.badge, sx + 4.2, y + 7.5);

    doc.setFont('times', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(...C.ink);
    doc.text(s.title, sx + 4.2, y + 13.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...C.secondary);
    const bLines = doc.splitTextToSize(s.body, stepW - 8.4);
    doc.text(bLines, sx + 4.2, y + 18.8, { lineHeightFactor: 1.4 });

    if (idx < 2) {
      doc.setDrawColor(...C.muted);
      doc.setLineWidth(0.45);
      const ax = sx + stepW + 1.1;
      const ay = y + stepH / 2;
      doc.line(ax, ay, ax + 2.8, ay);
      doc.line(ax + 1.8, ay - 1.2, ax + 2.8, ay);
      doc.line(ax + 1.8, ay + 1.2, ax + 2.8, ay);
    }
  });

  y += stepH + 10;

  // Section 5: Governance, Privacy & Security Baseline
  y = drawSectionHeading(doc, marginX, y, '5. Trust, Privacy & Standards Built In');

  const trustItems = [
    ['Patient Privacy (Kenya DPA 2019)', 'Keyed HMAC-SHA256 pseudonymization (no patient names or raw IDs), small-cell suppression (n < 5), and geographic masking in public views.'],
    ['Access & Auditability', 'Role-based permissions, forced password rotation, TOTP MFA with recovery codes, audited 2-hour break-glass access, and append-only audit triggers.'],
    ['Global AMR Standards', 'Aligns with CLSI M100, CLSI M39, EUCAST v16.1, WHO AWaRe, WHO GLASS, and WHO ESBL Tricycle reference frameworks.'],
    ['Verified Software Integrity', '32/32 backend tests, 7/7 frontend tests, TypeScript checks, and 9/9 SHA-256 verified zero-pickle ML artifact checksums pass cleanly.'],
    ['Why Local Validation Matters', 'The public NCBI cohort (n = 13,345) lacks bedside covariates and shows African selection bias (90.0% MDR in n = 369) plus temporal drift (0.842 to 0.705 AUROC).'],
  ];

  const colT1 = 56;
  const colT2 = contentW - colT1;
  doc.setFillColor(...C.ink);
  doc.rect(marginX, y, contentW, 7.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.pageBg);
  doc.text('Governance Pillar', marginX + 3.2, y + 5.1);
  doc.text('Evidence & Protection in Place', marginX + colT1 + 3.2, y + 5.1);
  y += 7.6;

  trustItems.forEach(([pillar, detail], idx) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const dLines = doc.splitTextToSize(detail, colT2 - 6.5);
    const pLines = doc.splitTextToSize(pillar, colT1 - 6.5);
    const rowH = Math.max(dLines.length * 3.85, pLines.length * 3.85) + 6;

    doc.setFillColor(...(idx % 2 === 0 ? C.white : C.sand));
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.22);
    doc.rect(marginX, y, contentW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...C.ink);
    doc.text(pLines, marginX + 3.2, y + 5.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...C.secondary);
    doc.text(dLines, marginX + colT1 + 3.2, y + 5.4);

    y += rowH;
  });

  y += 10;

  // Section 6: Partnership Readiness Checklist (two side-by-side panels)
  y = drawSectionHeading(doc, marginX, y, '6. Hospital Partnership Readiness');

  const panelW = (contentW - 6) / 2;
  const readyPoints = [
    'Workflow & surveillance pilot (antibiograms, cluster alerts, 47-county map)',
    'Offline encrypted field entry with conflict protection (409 checks)',
    'Strict WHONET & HL7 FHIR validation and CLSI M100 safety checks',
    'Role separation, MFA, break-glass review & append-only audit logs',
    'PostgreSQL 16 migration schema, export script & backup restore drill',
  ];
  const gatePoints = [
    'Live Docker smoke test for XGBoost shadow inference & PostgreSQL 16',
    'Production HTTPS hosting, automated encrypted backups & real SMTP',
    'Kenya ODPC registration & signed Data Processing Agreements (DPAs)',
    'ERC/IRB ethics approval & clinician sign-off on MDR definitions',
    'Independent security penetration test before handling live records',
  ];

  const renderChecklistPanel = (px, title, items, accent, bg) => {
    const bulletSpacing = 8.4;
    const pHeight = 14 + items.length * bulletSpacing + 4;
    doc.setFillColor(...bg);
    doc.setDrawColor(...C.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(px, y, panelW, pHeight, 2.5, 2.5, 'FD');
    doc.setFillColor(...accent);
    doc.rect(px, y, panelW, 1.9, 'F');

    doc.setFont('times', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...C.ink);
    doc.text(title, px + 4.5, y + 8.3);

    let iy = y + 14.5;
    items.forEach((item) => {
      doc.setFillColor(...accent);
      doc.circle(px + 5.7, iy - 1.1, 1.0, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...C.secondary);
      const lines = doc.splitTextToSize(item, panelW - 13);
      doc.text(lines, px + 9, iy, { lineHeightFactor: 1.32 });
      iy += bulletSpacing;
    });
    return pHeight;
  };

  const h1 = renderChecklistPanel(marginX, 'Ready Today (Shadow Pilot)', readyPoints, C.olive, C.oliveTint);
  const h2 = renderChecklistPanel(marginX + panelW + 6, 'Required Before Live Hospital Data', gatePoints, C.terracotta, C.calloutBg);
  y += Math.max(h1, h2) + 9;

  // Closing executive takeaway box
  const takeawayText =
    'Bottom Line for Partners: AMR Nexus is ready to be introduced to hospitals as a structured shadow-mode surveillance and workflow pilot. Complete the operational, legal, and Docker verification gates above before ingesting live patient-derived records, and keep clinical dosing outside model scope until local Kenyan recalibration and ethics approval are complete.';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const tkLines = doc.splitTextToSize(takeawayText, contentW - 12);
  const tkH = tkLines.length * 4.2 + 9;

  doc.setFillColor(...C.ink);
  doc.roundedRect(marginX, y, contentW, tkH, 2.5, 2.5, 'F');
  doc.setFillColor(...C.olive);
  doc.rect(marginX, y, 2.4, tkH, 'F');
  doc.setTextColor(...C.pageBg);
  doc.text(tkLines, marginX + 6.5, y + 6.8, { lineHeightFactor: 1.36 });

  drawFooter(doc, pageW, pageH, marginX, 2, 2);

  // Save strictly to docs/ (never served inside public/)
  const arrayBuffer = doc.output('arraybuffer');
  const buffer = Buffer.from(arrayBuffer);

  fs.mkdirSync(path.dirname(OUT_DOCS), { recursive: true });
  fs.writeFileSync(OUT_DOCS, buffer);

  console.log(`Generated ${OUT_DOCS} (${buffer.length} bytes, 2 pages)`);
}

buildPdf();
