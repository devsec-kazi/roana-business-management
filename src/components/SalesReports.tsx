import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, Timestamp } from 'firebase/firestore';
import { format, endOfDay, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toast } from 'sonner';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestore-utils';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

interface SalesInvoice {
  id: string;
  invoiceNo?: string;
  customerName?: string;
  date: Timestamp | Date | string;
  totalAmount?: number;
  advanceAmount?: number;
  dueAmount?: number;
  paymentStatus?: 'Paid' | 'Due';
  paymentMethod?: string;
}

type RangeMode = 'daily' | 'weekly' | 'monthly' | 'custom';
type PaymentMethodFilter = 'all' | 'cash' | 'bank' | 'bkash';

function asDate(value: SalesInvoice['date']): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value && typeof (value as any).toDate === 'function') return (value as any).toDate();
  if (value && typeof (value as any).seconds === 'number') return new Date((value as any).seconds * 1000);
  return value instanceof Date ? value : new Date(value);
}

function csvCell(value: string | number) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function normalizePaymentMethod(method?: string): 'Cash' | 'Bank' | 'bKash' | 'Not specified' {
  const normalized = (method || '').trim().toLowerCase();
  if (normalized.includes('cash')) return 'Cash';
  if (normalized.includes('bank')) return 'Bank';
  if (normalized.includes('bkash') || normalized.includes('b-kash')) return 'bKash';
  return 'Not specified';
}

function getReceivedAmount(invoice: SalesInvoice): number {
  if (invoice.advanceAmount !== undefined) return Number(invoice.advanceAmount || 0);
  if (invoice.paymentStatus === 'Paid') return Number(invoice.totalAmount || 0);
  return Number(invoice.dueAmount ?? invoice.totalAmount) === 0 ? Number(invoice.totalAmount || 0) : 0;
}

function getInvoiceRows(invoices: SalesInvoice[]) {
  return invoices.map((invoice) => [
    format(asDate(invoice.date), 'dd MMM yyyy'),
    invoice.customerName || '—',
    Number(invoice.totalAmount || 0).toLocaleString(),
    getReceivedAmount(invoice).toLocaleString(),
    Number(invoice.dueAmount ?? Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.advanceAmount || 0))).toLocaleString(),
    normalizePaymentMethod(invoice.paymentMethod),
  ]);
}

function getInvoiceTotals(invoices: SalesInvoice[]) {
  return invoices.reduce((result, invoice) => ({
    total: result.total + Number(invoice.totalAmount || 0),
    received: result.received + getReceivedAmount(invoice),
    due: result.due + Number(invoice.dueAmount ?? Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.advanceAmount || 0))),
  }), { total: 0, received: 0, due: 0 });
}

export function SalesReports() {
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [rangeMode, setRangeMode] = useState<RangeMode>('daily');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('all');
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [customStart, setCustomStart] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState(format(new Date(), 'yyyy-MM-dd'));

  useEffect(() => {
    const unsubscribe = onSnapshot(
      query(collection(db, 'invoices'), orderBy('date', 'desc')),
      (snapshot) => setInvoices(snapshot.docs.map((invoiceDoc) => ({ id: invoiceDoc.id, ...invoiceDoc.data() }) as SalesInvoice)),
      (error) => handleFirestoreError(error, OperationType.GET, 'invoices')
    );
    return unsubscribe;
  }, []);

  const dateRange = useMemo(() => {
    const anchor = new Date(`${selectedDate}T12:00:00`);
    if (rangeMode === 'daily') return { start: startOfDay(anchor), end: endOfDay(anchor) };
    if (rangeMode === 'weekly') return { start: startOfWeek(anchor, { weekStartsOn: 1 }), end: endOfWeek(anchor, { weekStartsOn: 1 }) };
    if (rangeMode === 'monthly') return { start: startOfMonth(anchor), end: endOfMonth(anchor) };
    return { start: startOfDay(new Date(`${customStart}T00:00:00`)), end: endOfDay(new Date(`${customEnd}T23:59:59`)) };
  }, [rangeMode, selectedDate, customStart, customEnd]);

  const reportRows = useMemo(() => invoices
    .filter((invoice) => {
      const date = asDate(invoice.date);
      const matchesDate = !Number.isNaN(date.getTime()) && date >= dateRange.start && date <= dateRange.end;
      const method = normalizePaymentMethod(invoice.paymentMethod).toLowerCase();
      const matchesMethod = paymentMethodFilter === 'all' || method === paymentMethodFilter;
      return matchesDate && matchesMethod;
    })
    .sort((a, b) => asDate(a.date).getTime() - asDate(b.date).getTime()), [invoices, dateRange, paymentMethodFilter]);

  const dailyRange = useMemo(() => {
    const date = new Date(`${selectedDate}T12:00:00`);
    return { start: startOfDay(date), end: endOfDay(date) };
  }, [selectedDate]);

  const dailyInvoices = useMemo(() => invoices
    .filter((invoice) => {
      const date = asDate(invoice.date);
      const matchesDate = !Number.isNaN(date.getTime()) && date >= dailyRange.start && date <= dailyRange.end;
      const method = normalizePaymentMethod(invoice.paymentMethod).toLowerCase();
      const matchesMethod = paymentMethodFilter === 'all' || method === paymentMethodFilter;
      return matchesDate && matchesMethod;
    })
    .sort((a, b) => asDate(a.date).getTime() - asDate(b.date).getTime()), [invoices, dailyRange, paymentMethodFilter]);

  const totals = useMemo(() => getInvoiceTotals(reportRows), [reportRows]);
  const rangeLabel = `${format(dateRange.start, 'dd MMM yyyy')} - ${format(dateRange.end, 'dd MMM yyyy')}`;
  const rows = getInvoiceRows(reportRows);
  const paymentMethodLabel = paymentMethodFilter === 'all' ? 'All payment methods' : `Payment: ${paymentMethodFilter === 'bkash' ? 'bKash' : paymentMethodFilter[0].toUpperCase() + paymentMethodFilter.slice(1)}`;

  const downloadPdfForRange = (start: Date, end: Date, reportInvoices: SalesInvoice[], title: string, filePrefix: string) => {
    if (!reportInvoices.length) {
      toast.info('No sales found for this date range and payment method.');
      return;
    }

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const reportTotals = getInvoiceTotals(reportInvoices);
    const isSingleDay = format(start, 'yyyyMMdd') === format(end, 'yyyyMMdd');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.setTextColor(90, 64, 0);
    pdf.text(title, 14, 16);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(60, 60, 60);
    pdf.text(`${isSingleDay ? 'Date' : 'Period'}: ${isSingleDay ? format(start, 'dd MMMM yyyy') : `${format(start, 'dd MMM yyyy')} - ${format(end, 'dd MMM yyyy')}`}`, 14, 23);
    pdf.text(`${paymentMethodLabel}   |   Sales: ${reportTotals.total.toLocaleString()} BDT   Received: ${reportTotals.received.toLocaleString()} BDT   Due: ${reportTotals.due.toLocaleString()} BDT`, 14, 30);
    autoTable(pdf, {
      startY: 36,
      head: [['Date', 'Name', 'Total Amount (BDT)', 'Received (BDT)', 'Due (BDT)', 'Payment Method']],
      body: getInvoiceRows(reportInvoices),
      theme: 'grid',
      headStyles: { fillColor: [197, 160, 40], textColor: [45, 35, 10] },
      styles: { fontSize: 9, cellPadding: 3 },
    });
    pdf.save(`${filePrefix}-${paymentMethodFilter}-${format(start, 'yyyyMMdd')}-${format(end, 'yyyyMMdd')}.pdf`);
  };

  const downloadPdf = () => {
    const reportTitle = rangeMode === 'daily' ? 'Daily Sales Report'
      : rangeMode === 'weekly' ? 'Weekly Sales Report'
        : rangeMode === 'monthly' ? 'Monthly Sales Report' : 'Custom Sales Report';
    downloadPdfForRange(dateRange.start, dateRange.end, reportRows, reportTitle, 'sales-report');
  };

  const downloadDailyPdf = () => {
    downloadPdfForRange(dailyRange.start, dailyRange.end, dailyInvoices, 'Daily Sales Report', 'daily-sales');
  };

  const downloadCsv = () => {
    const content = [
      ['Date', 'Name', 'Total Amount (BDT)', 'Received (BDT)', 'Due (BDT)', 'Payment Method'].map(csvCell).join(','),
      ...rows.map((row) => row.map(csvCell).join(',')),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sales-report-${paymentMethodFilter}-${format(dateRange.start, 'yyyyMMdd')}-${format(dateRange.end, 'yyyyMMdd')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.25em] font-bold text-primary">Sales &amp; Reports</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-primary">Sales Report</h1>
        <p className="mt-1 text-sm text-muted-foreground">Review daily, weekly, monthly, or custom-period sales and download the report.</p>
      </header>

      <Card className="border-border shadow-sm">
        <CardHeader><CardTitle className="text-lg">Report period</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div className="space-y-1.5">
              <Label>Sales period</Label>
              <Select value={rangeMode} onValueChange={(value) => setRangeMode(value as RangeMode)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="custom">Custom range</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {rangeMode !== 'custom' ? (
              <div className="space-y-1.5"><Label htmlFor="sales-report-date">Choose date</Label><Input id="sales-report-date" type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></div>
            ) : (
              <>
                <div className="space-y-1.5"><Label htmlFor="sales-report-start">From</Label><Input id="sales-report-start" type="date" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="sales-report-end">To</Label><Input id="sales-report-end" type="date" value={customEnd} min={customStart} onChange={(event) => setCustomEnd(event.target.value)} /></div>
              </>
            )}
            <div className="space-y-1.5">
              <Label>Payment method</Label>
              <Select value={paymentMethodFilter} onValueChange={(value) => setPaymentMethodFilter(value as PaymentMethodFilter)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All methods</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="bank">Bank</SelectItem>
                  <SelectItem value="bkash">bKash</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button type="button" onClick={downloadPdf} disabled={!reportRows.length} className="flex-1"><Download className="h-4 w-4 mr-2" />Download PDF</Button>
              <Button type="button" variant="outline" onClick={downloadCsv} disabled={!reportRows.length} aria-label="Download CSV"><FileSpreadsheet className="h-4 w-4" /></Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Showing {rangeLabel} · {paymentMethodLabel}</p>
        </CardContent>
      </Card>

      <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-white shadow-sm">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Quick download</p>
            <h2 className="mt-1 text-lg font-bold text-primary">Daily Sales · {format(dailyRange.start, 'dd MMMM yyyy')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{paymentMethodLabel} · {dailyInvoices.length} {dailyInvoices.length === 1 ? 'sale' : 'sales'} · {getInvoiceTotals(dailyInvoices).received.toLocaleString()} BDT received</p>
          </div>
          <Button type="button" onClick={downloadDailyPdf} disabled={!dailyInvoices.length} className="shrink-0 bg-amber-600 text-white hover:bg-amber-700">
            <Download className="mr-2 h-4 w-4" />Download Daily Sales PDF
          </Button>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: 'Total Sales', value: totals.total },
          { label: 'Payment Received', value: totals.received },
          { label: 'Due Balance', value: totals.due },
        ].map((item) => <Card key={item.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 text-xl font-bold text-primary">{item.value.toLocaleString()} BDT</p></CardContent></Card>)}
      </div>

      <Card className="overflow-hidden border-border shadow-sm">
        <CardHeader className="border-b"><CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5" />Sales entries ({reportRows.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          {reportRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No sales found for this period and payment method.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead className="bg-muted/60"><tr>{['Date', 'Name', 'Total Amount', 'Received', 'Due', 'Payment Method'].map((heading) => <th key={heading} className="px-4 py-3 text-left font-semibold text-primary">{heading}</th>)}</tr></thead>
                <tbody>{reportRows.map((invoice) => <tr key={invoice.id} className="border-t border-border hover:bg-muted/30">
                  <td className="px-4 py-3 whitespace-nowrap">{format(asDate(invoice.date), 'dd MMM yyyy')}</td>
                  <td className="px-4 py-3">{invoice.customerName || '—'}</td>
                  <td className="px-4 py-3">{Number(invoice.totalAmount || 0).toLocaleString()} BDT</td>
                  <td className="px-4 py-3">{getReceivedAmount(invoice).toLocaleString()} BDT</td>
                  <td className="px-4 py-3">{Number(invoice.dueAmount ?? Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.advanceAmount || 0))).toLocaleString()} BDT</td>
                  <td className="px-4 py-3">{normalizePaymentMethod(invoice.paymentMethod)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
