import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Branch, CustomerOrder } from '../data/kaffiikaData';

async function loadImageDataUrl(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function fmtDate(d: string | Date) {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleString();
}

function safeName(s: string) {
  return s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
}

async function createBaseDoc(title: string, branch: Branch | null) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 40;

  const logo = await loadImageDataUrl('/kaffiika-media/logo/kaffiika-logo.png');
  if (logo) {
    try { doc.addImage(logo, 'PNG', margin, y - 5, 90, 45); } catch { /* ignore */ }
  }

  doc.setTextColor(10, 30, 60);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Kaffiika Animal Feeds', margin + 105, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70, 85, 105);
  doc.text('Kaffiika Animal Feeds Headoffice Mengo, Sentema Road, Kampala, Uganda', margin + 105, y + 26);
  doc.text('Tel: +256 755 247149 | Email: kaffiikanimalfeeds@gmail.com', margin + 105, y + 39);

  y += 62;
  doc.setDrawColor(6, 90, 167);
  doc.setLineWidth(1.2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 24;

  doc.setTextColor(10, 30, 60);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(title, margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  y += 14;

  if (branch) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(6, 90, 167);
    doc.text('Branch Details', margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const branchLines = [
      `${branch.name}${branch.region ? ` (${branch.region})` : ''}`,
      `Manager: ${branch.manager || '-'}`,
      `Address: ${branch.location || '-'}`,
      `Phone: ${(branch.phones || []).join(', ') || '-'}`,
      `Email: ${branch.email || '-'}`,
    ];
    branchLines.forEach((line) => { doc.text(line, margin, y); y += 12; });
  }

  y += 8;
  return { doc, margin, y, pageWidth };
}

function addFooter(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Kaffiika Animal Feeds - Confidential Report', 40, pageHeight - 28);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 40, pageHeight - 28, { align: 'right' });
  }
}

export async function generateOrdersReportPdf(orders: CustomerOrder[], branch: Branch | null) {
  const { doc, margin, y } = await createBaseDoc('Orders Report', branch);
  const total = orders.reduce((s, o) => s + (Number(o.totalAmountUgx) || 0), 0);
  const totalBags = orders.reduce((s, o) => s + (Number(o.totalBags) || 0), 0);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Reference', 'Date', 'Customer', 'Phone', 'Branch', 'Status', 'Payment', 'Bags', 'Total (UGX)']],
    body: orders.map((o) => [
      o.reference || o.id,
      fmtDate(o.createdAt),
      o.customerName || '-',
      o.customerPhone || '-',
      o.branchName || '-',
      (o.paymentMethod === 'pesapal' && o.paymentStatus === 'failed') ? 'Failed' : (o.status || '-'),
      `${o.paymentMethod || 'pay_later'} / ${o.paymentStatus || 'unpaid'}`,
      String(o.totalBags ?? 0),
      (Number(o.totalAmountUgx) || 0).toLocaleString(),
    ]),
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [6, 90, 167], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 251] },
    columnStyles: { 8: { halign: 'right' }, 7: { halign: 'right' } },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || y + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(10, 30, 60);
  doc.text(`Total Orders: ${orders.length}`, margin, finalY + 24);
  doc.text(`Total Bags: ${totalBags}`, margin, finalY + 38);
  doc.text(`Grand Total: UGX ${total.toLocaleString()}`, margin, finalY + 52);

  addFooter(doc);
  const filename = `kaffiika-orders-report-${safeName(branch?.name || 'all-branches')}-${new Date().toISOString().slice(0, 10)}.pdf`;
  return { doc, filename };
}

export async function generateLogsReportPdf(logs: any[], branch: Branch | null) {
  const { doc, margin, y } = await createBaseDoc('System Activity Logs Report', branch);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Time', 'Actor', 'Role', 'Action', 'Entity', 'Details']],
    body: logs.map((l) => [
      fmtDate(l.created_at || l.createdAt),
      l.actor_email || l.actorEmail || 'system',
      l.actor_role || l.actorRole || '-',
      l.action || '-',
      `${l.entity_type || l.entityType || '-'}${(l.entity_id || l.entityId) ? ` #${l.entity_id || l.entityId}` : ''}`,
      l.details ? JSON.stringify(l.details).slice(0, 180) : '-',
    ]),
    styles: { fontSize: 7.5, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [6, 90, 167], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 251] },
    columnStyles: { 5: { cellWidth: 150 } },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || y + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(10, 30, 60);
  doc.text(`Total Log Entries: ${logs.length}`, margin, finalY + 24);

  addFooter(doc);
  const filename = `kaffiika-logs-report-${safeName(branch?.name || 'all-branches')}-${new Date().toISOString().slice(0, 10)}.pdf`;
  return { doc, filename };
}

export async function generatePipelineReportPdf(orders: CustomerOrder[], branch: Branch | null) {
  const { doc, margin, y } = await createBaseDoc('Transaction Pipeline Report', branch);
  const quotes = orders.filter((o) => !(o.paymentMethod === 'pesapal' && o.paymentStatus === 'completed'));
  const mobileCompleted = orders.filter((o) => o.paymentMethod === 'pesapal' && o.paymentStatus === 'completed');
  const sum = (arr: CustomerOrder[]) => arr.reduce((s, o) => s + (Number(o.totalAmountUgx) || 0), 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 30, 60);
  doc.text('Pipeline Summary', margin, y);
  autoTable(doc, {
    startY: y + 8,
    margin: { left: margin, right: margin },
    head: [['Pipeline', 'Count', 'Total Bags', 'Total Amount (UGX)']],
    body: [
      ['Order Quotes / Proformas Sent', String(quotes.length), String(quotes.reduce((s, o) => s + (Number(o.totalBags) || 0), 0)), sum(quotes).toLocaleString()],
      ['Mobile Money Completed (Pesapal)', String(mobileCompleted.length), String(mobileCompleted.reduce((s, o) => s + (Number(o.totalBags) || 0), 0)), sum(mobileCompleted).toLocaleString()],
      ['All Orders', String(orders.length), String(orders.reduce((s, o) => s + (Number(o.totalBags) || 0), 0)), sum(orders).toLocaleString()],
    ],
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [6, 90, 167], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 247, 251] },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  });

  let nextY = ((doc as any).lastAutoTable?.finalY || y + 40) + 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Order Quotes / Proformas Sent', margin, nextY);
  autoTable(doc, {
    startY: nextY + 8,
    margin: { left: margin, right: margin },
    head: [['Reference', 'Date', 'Customer', 'Branch', 'Payment', 'Status', 'Total (UGX)']],
    body: quotes.map((o) => [o.reference || o.id, fmtDate(o.createdAt), o.customerName || '-', o.branchName || '-', `${o.paymentMethod || 'pay_later'} / ${o.paymentStatus || 'unpaid'}`, o.status || '-', (Number(o.totalAmountUgx) || 0).toLocaleString()]),
    styles: { fontSize: 7.5, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [245, 158, 11], textColor: [30, 41, 59], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [255, 251, 235] },
    columnStyles: { 6: { halign: 'right' } },
  });

  nextY = ((doc as any).lastAutoTable?.finalY || nextY + 40) + 24;
  if (nextY > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); nextY = 50; }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 30, 60);
  doc.text('Mobile Money Completed Orders', margin, nextY);
  autoTable(doc, {
    startY: nextY + 8,
    margin: { left: margin, right: margin },
    head: [['Reference', 'Date', 'Customer', 'Branch', 'Payment Ref', 'Status', 'Total (UGX)']],
    body: mobileCompleted.map((o) => [o.reference || o.id, fmtDate(o.createdAt), o.customerName || '-', o.branchName || '-', o.paymentConfirmationCode || o.pesapalOrderTrackingId || '-', o.status || '-', (Number(o.totalAmountUgx) || 0).toLocaleString()]),
    styles: { fontSize: 7.5, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [240, 253, 244] },
    columnStyles: { 6: { halign: 'right' } },
  });

  addFooter(doc);
  const filename = `kaffiika-transaction-pipeline-${safeName(branch?.name || 'all-branches')}-${new Date().toISOString().slice(0, 10)}.pdf`;
  return { doc, filename };
}

export function downloadPdf(doc: jsPDF, filename: string) {
  doc.save(filename);
}

export async function shareOrSendPdf(doc: jsPDF, filename: string, opts: { method: 'whatsapp' | 'email'; phone?: string; email?: string; subject?: string; message?: string }) {
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  const text = opts.message || 'Please find the attached Kaffiika report.';

  // Try Web Share API with file (mobile-friendly)
  try {
    const nav: any = navigator;
    if (nav.canShare && nav.canShare({ files: [file] }) && nav.share) {
      await nav.share({ title: opts.subject || filename, text, files: [file] });
      return { shared: true };
    }
  } catch {
    // fall through
  }

  // Fallback: download then open channel
  downloadPdf(doc, filename);
  if (opts.method === 'whatsapp') {
    const phone = String(opts.phone || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(`${text}\n\nReport file: ${filename} (downloaded to your device - please attach it).`)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  } else {
    const mailto = `mailto:${encodeURIComponent(opts.email || '')}?subject=${encodeURIComponent(opts.subject || 'Kaffiika Report')}&body=${encodeURIComponent(`${text}\n\nReport file: ${filename} has been downloaded to your device - please attach it to this email.`)}`;
    window.location.href = mailto;
  }
  return { shared: false };
}
