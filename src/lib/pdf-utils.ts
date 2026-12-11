import { doc, getDoc, Timestamp } from 'firebase/firestore';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { db } from '../firebase';

export interface PdfInvoiceItem {
  product?: string;
  category?: string;
  quantity?: number;
  costPerProduct?: number;
  total?: number;
}

export interface PdfCustomerInfo {
  customerId?: string;
  name?: string;
  address?: string;
  mobile?: string;
  type?: 'VIP' | 'Regular' | string;
}

export interface PdfInvoiceData {
  invoiceNo?: string;
  customerId?: string;
  customerName?: string;
  customerType?: 'VIP' | 'Regular' | string;
  date?: Timestamp | Date | string | { seconds: number } | null;
  items?: PdfInvoiceItem[];
  totalAmount?: number;
  advancePercentage?: number;
  advanceAmount?: number;
  dueAmount?: number;
  paymentMethod?: string;
  paymentStatus?: 'Paid' | 'Due' | string;
}

const DEFAULT_APP_SETTINGS = {
  companyName: 'Roana Gown & Glory',
  companyAddress: 'Mirpur 12, Dhaka, Bangladesh',
  bkashNumber: '01892799997',
  paymentNote: 'Thank you!',
  companyLogo: '',
  bkashLogo: '',
  bankName: 'Dutch-Bangla Bank',
  bankAccountName: 'Roana Gown & Glory',
  bankAccountNumber: '2111100616555',
  bankRoutingNumber: '090263581',
  bankBranch: 'Pallabi Branch, Dhaka',
};

export function toValidDate(value: unknown): Date {
  if (!value) return new Date();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? new Date() : value;
  if (typeof (value as any)?.toDate === 'function') {
    const d = (value as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  }
  if (typeof (value as any)?.seconds === 'number') {
    const d = new Date((value as any).seconds * 1000);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }
  const parsed = new Date(value as string | number);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = dataUrl.toLowerCase();
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) return 'JPEG';
  if (lower.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Invoice.pdf';
}

export async function generateInvoicePDF(
  invoiceData: PdfInvoiceData,
  customer?: PdfCustomerInfo | null
): Promise<string> {
  const pdfDoc = new jsPDF();

  let fetchedSettings: Record<string, any> = {};
  try {
    const settingsSnap = await getDoc(doc(db, 'settings', 'app'));
    if (settingsSnap.exists()) {
      fetchedSettings = settingsSnap.data() || {};
    }
  } catch (err) {
    console.warn('Could not fetch app settings for PDF, using defaults:', err);
  }

  const companyName = String(fetchedSettings.companyName || DEFAULT_APP_SETTINGS.companyName);
  const companyAddress = String(fetchedSettings.companyAddress || DEFAULT_APP_SETTINGS.companyAddress);
  const bkashNumber = String(fetchedSettings.bkashNumber || DEFAULT_APP_SETTINGS.bkashNumber);
  const companyLogo = typeof fetchedSettings.companyLogo === 'string' ? fetchedSettings.companyLogo : '';
  const paymentNote = String(fetchedSettings.paymentNote || DEFAULT_APP_SETTINGS.paymentNote);
  const bankName = String(fetchedSettings.bankName || DEFAULT_APP_SETTINGS.bankName);
  const bankAccountName = String(fetchedSettings.bankAccountName || DEFAULT_APP_SETTINGS.bankAccountName);
  const bankAccountNumber = String(fetchedSettings.bankAccountNumber || DEFAULT_APP_SETTINGS.bankAccountNumber);
  const bankBranch = String(fetchedSettings.bankBranch || DEFAULT_APP_SETTINGS.bankBranch);

  const currentInvoiceNo = String(invoiceData.invoiceNo || 'INVOICE');
  const currentDate = toValidDate(invoiceData.date);
  const currentItems = Array.isArray(invoiceData.items) ? invoiceData.items : [];
  const currentTotal = Number(invoiceData.totalAmount || 0);

  const resolvedCustomer: PdfCustomerInfo = {
    customerId: String(customer?.customerId || invoiceData.customerId || 'N/A'),
    name: String(customer?.name || invoiceData.customerName || 'Client'),
    mobile: String(customer?.mobile || 'N/A'),
    address: String(customer?.address || 'N/A'),
    type: customer?.type || invoiceData.customerType || 'Regular',
  };

  pdfDoc.setFillColor(197, 160, 40);
  pdfDoc.rect(0, 0, 210, 65, 'F');
  pdfDoc.setFillColor(255, 255, 255);
  pdfDoc.rect(0, 65, 210, 1, 'F');
  const headerTextX = 65;
  const headerTextWidth = 120;

  let logoAdded = false;
  if (companyLogo) {
    try {
      pdfDoc.addImage(companyLogo, getImageFormat(companyLogo), 15, 12, 40, 40);
      logoAdded = true;
    } catch (e) {
      console.warn('Error adding logo to PDF, using fallback initial:', e);
    }
  }
  if (!logoAdded) {
    pdfDoc.setFillColor(255, 255, 255);
    pdfDoc.circle(35, 32, 18, 'F');
    pdfDoc.setTextColor(0, 0, 0);
    pdfDoc.setFontSize(22);
    pdfDoc.setFont('helvetica', 'bold');
    pdfDoc.text((companyName.charAt(0) || 'R').toUpperCase(), 35, 35, { align: 'center' });
  }

  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(22);
  pdfDoc.setTextColor(255, 255, 255);
  pdfDoc.text('ROANA GOWN & GLORY', headerTextX, 26, { maxWidth: 135, align: 'left' });

  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.setFontSize(10);
  pdfDoc.setTextColor(255, 255, 255);
  pdfDoc.text(companyAddress, headerTextX, 36, { maxWidth: headerTextWidth });
  pdfDoc.text(`Phone: ${bkashNumber} | Email: roanagown@gmail.com`, headerTextX, 45, { maxWidth: headerTextWidth });
  pdfDoc.text('Web: www.roanagownglory.com', headerTextX, 52, { maxWidth: headerTextWidth });

  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.setFontSize(32);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.text('SALES MEMO', 15, 90);

  pdfDoc.setFontSize(11);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.text('INVOICE NO:', 15, 102);
  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.text(currentInvoiceNo, 45, 102);

  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.text('ISSUE DATE:', 15, 108);
  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.text(format(currentDate, 'PPP').toUpperCase(), 45, 108);

  if (resolvedCustomer.type === 'VIP') {
    pdfDoc.setFillColor(0, 0, 0);
    pdfDoc.rect(15, 114, 45, 10, 'F');
    const starX = 20;
    const starY = 119;
    pdfDoc.setDrawColor(255, 255, 255);
    pdfDoc.setLineWidth(0.5);
    pdfDoc.line(starX, starY - 2, starX + 1, starY + 2);
    pdfDoc.line(starX + 1, starY + 2, starX - 2, starY - 0.5);
    pdfDoc.line(starX - 2, starY - 0.5, starX + 2, starY - 0.5);
    pdfDoc.line(starX + 2, starY - 0.5, starX - 1, starY + 2);
    pdfDoc.line(starX - 1, starY + 2, starX, starY - 2);

    pdfDoc.setTextColor(255, 255, 255);
    pdfDoc.setFont('helvetica', 'bold');
    pdfDoc.setFontSize(10);
    pdfDoc.text('VIP CLIENT', 36, 120.5, { align: 'center' });
    pdfDoc.setTextColor(0, 0, 0);
  }

  const payStatus = invoiceData.paymentStatus === 'Paid' ? 'Paid' : 'Due';

  if (payStatus === 'Paid') {
    pdfDoc.setDrawColor(34, 197, 94);
    pdfDoc.setLineWidth(1.2);
    pdfDoc.roundedRect(87, 69, 36, 12, 1.5, 1.5, 'D');
    pdfDoc.setLineWidth(0.4);
    pdfDoc.roundedRect(88.5, 70.5, 33, 9, 1, 1, 'D');

    pdfDoc.setTextColor(34, 197, 94);
    pdfDoc.setFontSize(13);
    pdfDoc.setFont('helvetica', 'bold');
    pdfDoc.text('PAID', 105, 77.5, { align: 'center' });
    pdfDoc.setTextColor(0, 0, 0);
  } else {
    pdfDoc.setDrawColor(220, 38, 38);
    pdfDoc.setLineWidth(1.2);
    pdfDoc.roundedRect(87, 69, 36, 12, 1.5, 1.5, 'D');
    pdfDoc.setLineWidth(0.4);
    pdfDoc.roundedRect(88.5, 70.5, 33, 9, 1, 1, 'D');

    pdfDoc.setTextColor(220, 38, 38);
    pdfDoc.setFontSize(13);
    pdfDoc.setFont('helvetica', 'bold');
    pdfDoc.text('DUE', 105, 77.5, { align: 'center' });
    pdfDoc.setTextColor(0, 0, 0);
  }

  pdfDoc.setFillColor(248, 250, 252);
  pdfDoc.rect(120, 80, 75, 50, 'F');
  pdfDoc.setDrawColor(226, 232, 240);
  pdfDoc.rect(120, 80, 75, 50);

  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(10);
  pdfDoc.setTextColor(100, 116, 139);
  pdfDoc.text('BILLING TO', 127, 90);

  pdfDoc.setFontSize(16);
  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.text(resolvedCustomer.name || 'N/A', 127, 100, { maxWidth: 62 });

  pdfDoc.setFontSize(10);
  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.setTextColor(71, 85, 105);
  pdfDoc.text(`Client ID: ${resolvedCustomer.customerId || 'N/A'}`, 127, 108);
  pdfDoc.text(`Mobile: ${resolvedCustomer.mobile || 'N/A'}`, 127, 114);
  pdfDoc.text(resolvedCustomer.address || 'N/A', 127, 120, { maxWidth: 60 });

  const tableData = currentItems.map((item) => [
    String(item?.product || '-'),
    String(item?.category || '-'),
    Number(item?.quantity || 0).toString(),
    Number(item?.costPerProduct || 0).toLocaleString(),
    Number(item?.total || 0).toLocaleString(),
  ]);

  const runAutoTable =
    typeof autoTable === 'function'
      ? autoTable
      : (autoTable as any)?.default;

  if (typeof runAutoTable === 'function') {
    runAutoTable(pdfDoc, {
      startY: 140,
      head: [['DESCRIPTION', 'CATEGORY', 'QTY', 'PRICE (BDT)', 'TOTAL (BDT)']],
      body: tableData.length > 0 ? tableData : [['-', '-', '0', '0', '0']],
      theme: 'grid',
      headStyles: {
        fillColor: [197, 160, 40],
        textColor: [255, 255, 255],
        fontSize: 9,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        minCellHeight: 12,
      },
      bodyStyles: {
        fontSize: 9,
        textColor: [30, 41, 59],
        minCellHeight: 10,
        valign: 'middle',
      },
      columnStyles: {
        0: { cellWidth: 65, halign: 'left' },
        1: { cellWidth: 30, halign: 'center' },
        2: { cellWidth: 15, halign: 'center' },
        3: { cellWidth: 35, halign: 'right' },
        4: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: 15, right: 15 },
      didDrawPage: () => {
        pdfDoc.setFontSize(8);
        pdfDoc.setTextColor(150, 150, 150);
        pdfDoc.text('Roana Gown & Glory - Professional Sales Memo', 105, 285, { align: 'center' });
      },
    });
  } else if (typeof (pdfDoc as any).autoTable === 'function') {
    (pdfDoc as any).autoTable({
      startY: 140,
      head: [['DESCRIPTION', 'CATEGORY', 'QTY', 'PRICE (BDT)', 'TOTAL (BDT)']],
      body: tableData.length > 0 ? tableData : [['-', '-', '0', '0', '0']],
      theme: 'grid',
      margin: { left: 15, right: 15 },
    });
  }

  let finalY = ((pdfDoc as any).lastAutoTable?.finalY ?? 165) + 15;
  if (finalY > 195) {
    pdfDoc.addPage();
    finalY = 30;
  }

  const summaryX = 130;

  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(10);
  pdfDoc.setTextColor(100, 116, 139);
  pdfDoc.text('SUBTOTAL:', summaryX, finalY);
  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.text(`${currentTotal.toLocaleString()} BDT`, 195, finalY, { align: 'right' });

  const advAmt = Number(invoiceData.advanceAmount ?? 0);
  const dueAmt = Number(invoiceData.dueAmount ?? Math.max(0, currentTotal - advAmt));
  const advPercentRepr = Number(
    invoiceData.advancePercentage ?? (currentTotal > 0 ? Math.round((advAmt / currentTotal) * 100) : 0)
  );

  pdfDoc.setTextColor(100, 116, 139);
  pdfDoc.text(`ADVANCE (${advPercentRepr}%):`, summaryX, finalY + 8);
  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.text(`${advAmt.toLocaleString()} BDT`, 195, finalY + 8, { align: 'right' });

  pdfDoc.setFontSize(9);
  pdfDoc.setTextColor(100, 116, 139);
  pdfDoc.text('PAYMENT RECEIVED BY:', summaryX, finalY + 14);
  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.text(String(invoiceData.paymentMethod || 'Not specified'), 195, finalY + 14, { align: 'right' });

  pdfDoc.setDrawColor(226, 232, 240);
  pdfDoc.setLineWidth(0.1);
  pdfDoc.line(summaryX, finalY + 18, 195, finalY + 18);

  pdfDoc.setFontSize(11);
  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.text(payStatus === 'Paid' ? 'TOTAL PAID:' : 'DUE AMOUNT:', summaryX, finalY + 24);

  if (payStatus === 'Paid') {
    pdfDoc.setTextColor(34, 197, 94);
  } else {
    pdfDoc.setTextColor(220, 38, 38);
  }
  pdfDoc.text(`${(payStatus === 'Paid' ? currentTotal : dueAmt).toLocaleString()} BDT`, 195, finalY + 24, {
    align: 'right',
  });

  const paymentInfoY = finalY + 36;
  const leftBoxX = 15;
  const rightBoxX = 105;
  const infoBoxWidth = 90;
  const infoBoxHeight = 36;

  pdfDoc.setFillColor(255, 255, 255);
  pdfDoc.setDrawColor(220, 220, 220);
  pdfDoc.setLineWidth(0.4);
  pdfDoc.roundedRect(leftBoxX, paymentInfoY, infoBoxWidth, infoBoxHeight, 2, 2, 'FD');
  pdfDoc.roundedRect(rightBoxX, paymentInfoY, infoBoxWidth, infoBoxHeight, 2, 2, 'FD');

  pdfDoc.setTextColor(0, 0, 0);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(10);
  pdfDoc.text('bKash Payment Information', leftBoxX + 5, paymentInfoY + 8);
  pdfDoc.text('Bank Transfer Information', rightBoxX + 5, paymentInfoY + 8);

  pdfDoc.setFontSize(8.2);
  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.setTextColor(64, 64, 64);
  pdfDoc.text('Merchant Number:', leftBoxX + 5, paymentInfoY + 16);
  pdfDoc.text(`A/C Name: ${bankAccountName}`, rightBoxX + 5, paymentInfoY + 16);
  pdfDoc.text(`A/C No: ${bankAccountNumber}`, rightBoxX + 5, paymentInfoY + 22);
  pdfDoc.text(`Bank: ${bankName}`, rightBoxX + 5, paymentInfoY + 28);
  pdfDoc.text(`Branch: ${bankBranch}`, rightBoxX + 5, paymentInfoY + 34);

  pdfDoc.setTextColor(226, 19, 110);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(9.5);
  pdfDoc.text(bkashNumber, leftBoxX + 5, paymentInfoY + 24);

  pdfDoc.setTextColor(100, 100, 100);
  pdfDoc.setFontSize(12);
  pdfDoc.setFont('times', 'italic');
  pdfDoc.text(paymentNote || 'Thank you!', 15, paymentInfoY + 50);
  pdfDoc.setFontSize(9);
  pdfDoc.setFont('courier', 'normal');
  pdfDoc.text('www.roanagownglory.com', 195, paymentInfoY + 50, { align: 'right' });

  pdfDoc.setTextColor(150, 150, 150);
  pdfDoc.setFontSize(8);
  pdfDoc.text('Professionally generated by Roana Gown & Glory Management System', 105, 290, {
    align: 'center',
  });

  const fileName = sanitizeFileName(`${currentInvoiceNo}_${resolvedCustomer.name || 'Invoice'}.pdf`);
  try {
    const blob = pdfDoc.output('blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    console.warn('Blob download failed, trying jsPDF save fallback:', e);
    pdfDoc.save(fileName);
  }

  return fileName;
}
