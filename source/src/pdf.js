import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
applyPlugin(jsPDF);

// Builds a printable A4 draw sheet: one table per round, scores filled where entered.
export function roundsPdf(st, pname) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const mode = st.mode === 'points' ? `Played to ${st.target} points` : `${st.minutes}-minute rounds`;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
  doc.text(st.title || 'Mixed Americano', 40, 50);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90);
  doc.text(`Mixed Americano · ${st.rounds.length} rounds · 4 courts · ${mode}`, 40, 68);
  doc.text(`Printed ${new Date().toLocaleDateString()}`, W - 40, 68, { align: 'right' });
  doc.setTextColor(0);
  let y = 88;
  st.rounds.forEach((rd, r) => {
    const body = rd.map((m) => {
      const sc = st.scores[`${r}-${m.court}`] || {};
      const f = (v) => (Number.isFinite(v) ? String(v) : '');
      return [`Court ${m.court}`, `${pname(st, m.a[0])} + ${pname(st, m.a[1])}`, f(sc.a), f(sc.b), `${pname(st, m.b[0])} + ${pname(st, m.b[1])}`];
    });
    doc.autoTable({
      startY: y,
      head: [[{ content: `Round ${r + 1}`, colSpan: 5, styles: { halign: 'left', fillColor: [11, 17, 23], textColor: [184, 248, 59], fontSize: 11 } }],
        ['Court', 'Team A', 'A', 'B', 'Team B']],
      body,
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 6, lineColor: [210, 214, 220], lineWidth: 0.5, textColor: [20, 20, 20] },
      headStyles: { fillColor: [235, 238, 242], textColor: [60, 60, 60], fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 56 }, 1: { cellWidth: 193 }, 4: { cellWidth: 194 }, 2: { cellWidth: 36, halign: 'center', fontStyle: 'bold' }, 3: { cellWidth: 36, halign: 'center', fontStyle: 'bold' } },
      margin: { left: 40, right: 40 },
      rowPageBreak: 'avoid',
      pageBreak: 'auto',
      didDrawPage: () => {},
    });
    y = doc.lastAutoTable.finalY + 14;
    if (y > doc.internal.pageSize.getHeight() - 150 && r < st.rounds.length - 1) { doc.addPage(); y = 40; }
  });
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(140); doc.text(`Page ${i} of ${n}`, W - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' }); }
  return doc.output('blob');
}
