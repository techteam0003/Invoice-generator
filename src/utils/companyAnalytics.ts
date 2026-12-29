import { Invoice, Vendor, Expense } from '../types';

export type DashboardStatusFilter = 'ALL' | 'PAID' | 'OPEN' | 'PARTIALLY_PAID' | 'UNPAID' | 'OVERDUE';

export type DrillDownFocusMode =
  | 'ALL'
  | 'PAID'
  | 'OPEN'
  | 'PARTIALLY_PAID'
  | 'UNPAID'
  | 'OVERDUE'
  | 'COLLECTED'
  | 'OUTSTANDING'
  | 'TAX';

export interface CompanyFilterState {
  selectedCompanyIds: string[];
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;   // YYYY-MM-DD or ''
  selectedMonth: number | 'ALL'; // 0..11 or 'ALL'
  selectedYear: number | 'ALL';  // e.g. 2026 or 'ALL'
  statusFilter: DashboardStatusFilter;
}

export interface DrillDownState {
  companyIds: string[];
  statusFilter: DashboardStatusFilter;
  focusMode: DrillDownFocusMode;
  title: string;
  subtitle?: string;
}

export interface CompanyOption {
  id: string;
  companyName: string;
  address: string;
  phone?: string;
  email?: string;
  isOrphan?: boolean; // True only if invoice references a vendorId no longer in vendors list
}

export interface InvoiceTaxSplit {
  gst: number;
  qst: number;
  hst: number;
  custom: number;
  total: number;
  realized: number;
  pending: number;
}

export interface CompanyMetrics {
  company: CompanyOption;
  // Invoice counts
  totalInvoices: number;
  sentToVendorCount: number;
  paidCount: number;
  openCount: number;
  partialCount: number;
  unpaidCount: number; // openCount + partialCount
  overdueCount: number;
  // Financial totals
  subtotalAmount: number;
  totalAmount: number;
  collectedAmount: number;
  outstandingAmount: number;
  // Tax totals
  taxTotal: number;
  taxCollectedRealized: number;
  taxPending: number;
  taxPaid: number; // from expenses matched by payee name
  matchedExpenseCount: number;
  gstTotal: number;
  qstTotal: number;
  hstTotal: number;
  customTaxTotal: number;
  // Additional metadata
  latestInvoiceDate: string | null;
  mostRecentPaymentDate: string | null;
  collectionRate: number; // 0..100
  paymentStatusLabel: 'Settled' | 'Overdue' | 'Partial' | 'Awaiting' | 'No Invoices';
}

export interface CombinedAnalytics {
  companyCount: number;
  totalInvoices: number;
  sentToVendorCount: number;
  paidCount: number;
  openCount: number;
  partialCount: number;
  unpaidCount: number;
  overdueCount: number;
  subtotalAmount: number;
  totalInvoiceValue: number;
  amountCollected: number;
  outstandingAmount: number;
  taxTotal: number;
  taxCollectedRealized: number;
  taxPending: number;
  taxPaid: number;
  matchedExpenseCount: number;
  gstTotal: number;
  qstTotal: number;
  hstTotal: number;
  customTaxTotal: number;
  collectionRate: number;
}

export const MONTH_OPTIONS: Array<{ value: number; label: string; short: string }> = [
  { value: 0, label: 'January', short: 'Jan' },
  { value: 1, label: 'February', short: 'Feb' },
  { value: 2, label: 'March', short: 'Mar' },
  { value: 3, label: 'April', short: 'Apr' },
  { value: 4, label: 'May', short: 'May' },
  { value: 5, label: 'June', short: 'Jun' },
  { value: 6, label: 'July', short: 'Jul' },
  { value: 7, label: 'August', short: 'Aug' },
  { value: 8, label: 'September', short: 'Sep' },
  { value: 9, label: 'October', short: 'Oct' },
  { value: 10, label: 'November', short: 'Nov' },
  { value: 11, label: 'December', short: 'Dec' },
];

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Safely parses YYYY-MM-DD or display date strings (e.g. "August 19, 2026")
 * into a local midnight Date object without UTC day-shift bugs.
 */
export function parseSafeDate(dateString?: string | null): Date | null {
  if (!dateString || typeof dateString !== 'string') return null;
  const trimmed = dateString.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

/**
 * Formats a Date into YYYY-MM-DD.
 */
export function toIsoDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Computes the calendar due Date for an invoice based on invoiceDate + dueDate terms.
 */
export function computeInvoiceDueDate(invoice: Invoice): Date | null {
  const rawDue = (invoice.dueDate || '').trim();
  if (!rawDue) return null;

  // Check if dueDate is already an explicit date
  if (/^\d{4}-\d{2}-\d{2}/.test(rawDue) || (rawDue.includes(',') && !rawDue.toLowerCase().includes('net'))) {
    return parseSafeDate(rawDue);
  }

  const invDate = parseSafeDate(invoice.invoiceDate) || parseSafeDate(invoice.createdAt);
  if (!invDate) return null;

  const lower = rawDue.toLowerCase();
  if (lower.includes('receipt')) {
    return new Date(invDate.getFullYear(), invDate.getMonth(), invDate.getDate());
  }

  const netMatch = /net\s*(\d+)/i.exec(rawDue);
  if (netMatch) {
    const days = parseInt(netMatch[1], 10);
    if (!isNaN(days)) {
      const due = new Date(invDate.getFullYear(), invDate.getMonth(), invDate.getDate());
      due.setDate(due.getDate() + days);
      return due;
    }
  }

  // Fallback for generic "<N> days"
  const daysMatch = /(\d+)\s*day/i.exec(rawDue);
  if (daysMatch) {
    const days = parseInt(daysMatch[1], 10);
    if (!isNaN(days)) {
      const due = new Date(invDate.getFullYear(), invDate.getMonth(), invDate.getDate());
      due.setDate(due.getDate() + days);
      return due;
    }
  }

  return null;
}

/**
 * Derived read-only overdue check: unpaid or partially paid invoice whose computed due date is before today.
 */
export function isInvoiceOverdue(invoice: Invoice, referenceToday?: Date): boolean {
  if (invoice.status === 'PAID') return false;
  const outstanding = getInvoiceOutstandingAmount(invoice);
  if (outstanding <= 0.001) return false;

  const dueDate = computeInvoiceDueDate(invoice);
  if (!dueDate) return false;

  const now = referenceToday || new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return dueDate.getTime() < today.getTime();
}

/**
 * Deduplicates invoices by unique ID to guarantee zero double-counting.
 */
export function deduplicateInvoices(invoices: Invoice[]): Invoice[] {
  const seen = new Set<string>();
  const result: Invoice[] = [];
  for (const inv of invoices || []) {
    if (!inv || !inv.id) continue;
    if (seen.has(inv.id)) continue;
    seen.add(inv.id);
    result.push(inv);
  }
  return result;
}

/**
 * Canonical company key for an invoice. Uses vendorId when present; falls back to normalized companyName.
 */
export function getInvoiceCompanyKey(invoice: Invoice): string {
  if (invoice.vendorId && invoice.vendorId.trim()) return invoice.vendorId.trim();
  const name = (invoice.vendor?.companyName || '').trim().toLowerCase();
  return name ? `name:${name}` : 'unknown';
}

/**
 * Builds the sorted list of existing companies from `vendors` without modifying DB records.
 * Also includes any invoice company whose vendor profile may have been deleted so totals stay 100% accurate.
 */
export function buildCompanyOptions(vendors: Vendor[], invoices: Invoice[]): CompanyOption[] {
  const map = new Map<string, CompanyOption>();
  const byName = new Map<string, string>();

  for (const v of vendors || []) {
    if (!v || !v.id) continue;
    map.set(v.id, {
      id: v.id,
      companyName: v.companyName || 'Unnamed Company',
      address: v.address || '',
      phone: v.phone,
      email: v.email,
      isOrphan: false,
    });
    if (v.companyName) {
      byName.set(v.companyName.trim().toLowerCase(), v.id);
    }
  }

  for (const inv of deduplicateInvoices(invoices)) {
    const key = getInvoiceCompanyKey(inv);
    if (map.has(key)) continue;

    // Avoid duplicating if invoice has a matching vendor name under a different legacy ID
    const normName = (inv.vendor?.companyName || '').trim().toLowerCase();
    if (normName && byName.has(normName)) continue;

    if (key !== 'unknown' || normName) {
      map.set(key, {
        id: key,
        companyName: inv.vendor?.companyName || 'Unknown Company',
        address: inv.vendor?.address || '',
        phone: inv.vendor?.phone,
        email: inv.vendor?.email,
        isOrphan: true,
      });
      if (normName) byName.set(normName, key);
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.companyName.localeCompare(b.companyName, undefined, { sensitivity: 'base' })
  );
}

/**
 * Checks whether an invoice belongs to a given company option (handles both vendorId match and name fallback).
 */
export function invoiceBelongsToCompany(invoice: Invoice, company: CompanyOption): boolean {
  if (invoice.vendorId && invoice.vendorId === company.id) return true;
  if (!invoice.vendorId && getInvoiceCompanyKey(invoice) === company.id) return true;
  // If invoice references a legacy vendorId not in vendors, match exact companyName when orphan isn't present
  const invName = (invoice.vendor?.companyName || '').trim().toLowerCase();
  const compName = company.companyName.trim().toLowerCase();
  if (invName && compName && invName === compName) {
    return true;
  }
  return false;
}

/**
 * Checks whether an invoice matches any selected companyId from the existing company options.
 */
export function invoiceMatchesCompanyIds(
  invoice: Invoice,
  selectedCompanyIds: string[],
  allCompanies: CompanyOption[]
): boolean {
  if (selectedCompanyIds.length === 0) return false;
  const selectedSet = new Set(selectedCompanyIds);
  if (invoice.vendorId && selectedSet.has(invoice.vendorId)) return true;
  const key = getInvoiceCompanyKey(invoice);
  if (selectedSet.has(key)) return true;

  const invName = (invoice.vendor?.companyName || '').trim().toLowerCase();
  if (!invName) return false;
  return allCompanies.some(
    (c) => selectedSet.has(c.id) && c.companyName.trim().toLowerCase() === invName
  );
}

/**
 * Returns paid/collected amount for an invoice, matching existing DashboardView logic.
 */
export function getInvoicePaidAmount(invoice: Invoice): number {
  const grandTotal = Number(invoice.grandTotal) || 0;
  if (invoice.status === 'PAID') return grandTotal;
  if (invoice.amountPaid !== undefined && !isNaN(Number(invoice.amountPaid))) {
    return Math.min(grandTotal, Math.max(0, Number(invoice.amountPaid)));
  }
  if (Array.isArray(invoice.payments) && invoice.payments.length > 0) {
    const sum = invoice.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    return Math.min(grandTotal, Math.max(0, sum));
  }
  return 0;
}

/**
 * Returns outstanding/remaining balance due for an invoice, matching existing DashboardView logic.
 */
export function getInvoiceOutstandingAmount(invoice: Invoice): number {
  if (invoice.status === 'PAID') return 0;
  if (invoice.balanceDue !== undefined && !isNaN(Number(invoice.balanceDue))) {
    return Math.max(0, Number(invoice.balanceDue));
  }
  const grandTotal = Number(invoice.grandTotal) || 0;
  const paid = getInvoicePaidAmount(invoice);
  return Math.max(0, grandTotal - paid);
}

/**
 * Returns the most recent payment date string for an invoice, if available.
 */
export function getInvoiceMostRecentPaymentDate(invoice: Invoice): string | null {
  const candidates: Array<{ raw: string; ts: number }> = [];

  if (invoice.paymentDate) {
    const d = parseSafeDate(invoice.paymentDate);
    if (d) candidates.push({ raw: invoice.paymentDate, ts: d.getTime() });
  }
  if (Array.isArray(invoice.payments)) {
    for (const p of invoice.payments) {
      if (p?.date) {
        const d = parseSafeDate(p.date);
        if (d) candidates.push({ raw: p.date, ts: d.getTime() });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.ts - a.ts);
  return candidates[0].raw;
}

/**
 * Returns the accurate tax split and realized vs pending tax for an invoice.
 */
export function getInvoiceTaxSplit(invoice: Invoice): InvoiceTaxSplit {
  const subtotal = Number(invoice.subtotal) || 0;
  const taxAmount = Number(invoice.taxAmount) || 0;
  const grandTotal = Number(invoice.grandTotal) || subtotal + taxAmount;

  let gst = 0;
  let qst = 0;
  let hst = 0;
  let custom = 0;

  if (invoice.taxType === 'QUEBEC') {
    gst =
      invoice.gstAmount !== undefined && !isNaN(Number(invoice.gstAmount))
        ? Number(invoice.gstAmount)
        : round2(subtotal * 0.05);
    qst =
      invoice.qstAmount !== undefined && !isNaN(Number(invoice.qstAmount))
        ? Number(invoice.qstAmount)
        : round2(subtotal * 0.09975);
  } else if (invoice.taxType === 'CUSTOM') {
    custom = taxAmount;
  } else {
    hst = taxAmount;
  }

  let realized = 0;
  if (invoice.status === 'PAID') {
    realized = taxAmount;
  } else {
    const paid = getInvoicePaidAmount(invoice);
    if (paid > 0 && grandTotal > 0) {
      const ratio = Math.min(1, paid / grandTotal);
      realized = taxAmount * ratio;
    }
  }

  const pending = Math.max(0, taxAmount - realized);
  return {
    gst: round2(gst),
    qst: round2(qst),
    hst: round2(hst),
    custom: round2(custom),
    total: round2(taxAmount),
    realized: round2(realized),
    pending: round2(pending),
  };
}

/**
 * Extracts available calendar years from existing invoice records (always sorted descending).
 */
export function getAvailableYears(invoices: Invoice[]): number[] {
  const years = new Set<number>();
  for (const inv of invoices || []) {
    const d = parseSafeDate(inv.invoiceDate) || parseSafeDate(inv.createdAt);
    if (d) years.add(d.getFullYear());
  }
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Filters invoices by date range, month, year, status, and selected companies.
 */
export function filterInvoicesByCriteria(
  invoices: Invoice[],
  filters: CompanyFilterState,
  allCompanies: CompanyOption[],
  overrideStatus?: DashboardStatusFilter,
  overrideCompanyIds?: string[]
): Invoice[] {
  const unique = deduplicateInvoices(invoices);
  const companyIds = overrideCompanyIds ?? filters.selectedCompanyIds;
  const status = overrideStatus ?? filters.statusFilter;
  const start = filters.startDate ? parseSafeDate(filters.startDate) : null;
  const end = filters.endDate ? parseSafeDate(filters.endDate) : null;
  const today = new Date();

  return unique.filter((inv) => {
    if (!invoiceMatchesCompanyIds(inv, companyIds, allCompanies)) {
      return false;
    }

    const invDate = parseSafeDate(inv.invoiceDate) || parseSafeDate(inv.createdAt);
    if (invDate) {
      if (filters.selectedYear !== 'ALL' && invDate.getFullYear() !== filters.selectedYear) {
        return false;
      }
      if (filters.selectedMonth !== 'ALL' && invDate.getMonth() !== filters.selectedMonth) {
        return false;
      }
      if (start && invDate.getTime() < start.getTime()) {
        return false;
      }
      if (end && invDate.getTime() > end.getTime()) {
        return false;
      }
    } else if (filters.selectedYear !== 'ALL' || filters.selectedMonth !== 'ALL' || start || end) {
      return false;
    }

    if (status === 'PAID' && inv.status !== 'PAID') return false;
    if (status === 'OPEN' && inv.status !== 'OPEN') return false;
    if (status === 'PARTIALLY_PAID' && inv.status !== 'PARTIALLY_PAID') return false;
    if (status === 'UNPAID' && inv.status === 'PAID') return false;
    if (status === 'OVERDUE' && !isInvoiceOverdue(inv, today)) return false;

    return true;
  });
}

/**
 * Filters expenses matching the same date/month/year window so taxPaid aligns with the selected period.
 */
function filterExpensesByDate(expenses: Expense[], filters: CompanyFilterState): Expense[] {
  const start = filters.startDate ? parseSafeDate(filters.startDate) : null;
  const end = filters.endDate ? parseSafeDate(filters.endDate) : null;

  return (expenses || []).filter((exp) => {
    const expDate = parseSafeDate(exp.date) || parseSafeDate(exp.createdAt);
    if (!expDate) {
      return filters.selectedYear === 'ALL' && filters.selectedMonth === 'ALL' && !start && !end;
    }
    if (filters.selectedYear !== 'ALL' && expDate.getFullYear() !== filters.selectedYear) return false;
    if (filters.selectedMonth !== 'ALL' && expDate.getMonth() !== filters.selectedMonth) return false;
    if (start && expDate.getTime() < start.getTime()) return false;
    if (end && expDate.getTime() > end.getTime()) return false;
    return true;
  });
}

/**
 * Computes individual analytics metrics for one company given already-filtered invoices and expenses.
 */
export function computeCompanyMetrics(
  company: CompanyOption,
  filteredInvoices: Invoice[],
  expenses: Expense[],
  filters: CompanyFilterState
): CompanyMetrics {
  const companyInvoices = deduplicateInvoices(filteredInvoices).filter((inv) =>
    invoiceBelongsToCompany(inv, company)
  );
  const today = new Date();

  let paidCount = 0;
  let openCount = 0;
  let partialCount = 0;
  let overdueCount = 0;

  let subtotalAmount = 0;
  let totalAmount = 0;
  let collectedAmount = 0;
  let outstandingAmount = 0;

  let taxTotal = 0;
  let taxCollectedRealized = 0;
  let taxPending = 0;
  let gstTotal = 0;
  let qstTotal = 0;
  let hstTotal = 0;
  let customTaxTotal = 0;

  let latestInvoiceTs = -Infinity;
  let latestInvoiceDate: string | null = null;
  let latestPaymentTs = -Infinity;
  let mostRecentPaymentDate: string | null = null;

  for (const inv of companyInvoices) {
    if (inv.status === 'PAID') paidCount += 1;
    else if (inv.status === 'PARTIALLY_PAID') partialCount += 1;
    else openCount += 1;

    if (isInvoiceOverdue(inv, today)) overdueCount += 1;

    subtotalAmount += Number(inv.subtotal) || 0;
    totalAmount += Number(inv.grandTotal) || 0;
    collectedAmount += getInvoicePaidAmount(inv);
    outstandingAmount += getInvoiceOutstandingAmount(inv);

    const tax = getInvoiceTaxSplit(inv);
    taxTotal += tax.total;
    taxCollectedRealized += tax.realized;
    taxPending += tax.pending;
    gstTotal += tax.gst;
    qstTotal += tax.qst;
    hstTotal += tax.hst;
    customTaxTotal += tax.custom;

    const invDate = parseSafeDate(inv.invoiceDate) || parseSafeDate(inv.createdAt);
    if (invDate && invDate.getTime() > latestInvoiceTs) {
      latestInvoiceTs = invDate.getTime();
      latestInvoiceDate = inv.invoiceDate || inv.createdAt;
    }

    const pmtRaw = getInvoiceMostRecentPaymentDate(inv);
    if (pmtRaw) {
      const pmtDate = parseSafeDate(pmtRaw);
      if (pmtDate && pmtDate.getTime() > latestPaymentTs) {
        latestPaymentTs = pmtDate.getTime();
        mostRecentPaymentDate = pmtRaw;
      }
    }
  }

  // Match expenses strictly by payee name === companyName (no fabrication or double-counting)
  const normComp = company.companyName.trim().toLowerCase();
  const dateFilteredExpenses = filterExpensesByDate(expenses, filters);
  let taxPaid = 0;
  let matchedExpenseCount = 0;
  if (normComp) {
    for (const exp of dateFilteredExpenses) {
      const payeeNorm = (exp.payee || '').trim().toLowerCase();
      if (payeeNorm && payeeNorm === normComp) {
        matchedExpenseCount += 1;
        taxPaid += Number(exp.taxAmount) || 0;
      }
    }
  }

  const totalInvoices = companyInvoices.length;
  const unpaidCount = openCount + partialCount;
  const collectionRate = totalAmount > 0 ? Math.min(100, Math.round((collectedAmount / totalAmount) * 100)) : 0;

  let paymentStatusLabel: CompanyMetrics['paymentStatusLabel'] = 'No Invoices';
  if (totalInvoices > 0) {
    if (paidCount === totalInvoices || outstandingAmount <= 0.001) {
      paymentStatusLabel = 'Settled';
    } else if (overdueCount > 0) {
      paymentStatusLabel = 'Overdue';
    } else if (collectedAmount > 0) {
      paymentStatusLabel = 'Partial';
    } else {
      paymentStatusLabel = 'Awaiting';
    }
  }

  return {
    company,
    totalInvoices,
    sentToVendorCount: totalInvoices, // Every generated invoice in this app is assigned to a vendor
    paidCount,
    openCount,
    partialCount,
    unpaidCount,
    overdueCount,
    subtotalAmount: round2(subtotalAmount),
    totalAmount: round2(totalAmount),
    collectedAmount: round2(collectedAmount),
    outstandingAmount: round2(outstandingAmount),
    taxTotal: round2(taxTotal),
    taxCollectedRealized: round2(taxCollectedRealized),
    taxPending: round2(taxPending),
    taxPaid: round2(taxPaid),
    matchedExpenseCount,
    gstTotal: round2(gstTotal),
    qstTotal: round2(qstTotal),
    hstTotal: round2(hstTotal),
    customTaxTotal: round2(customTaxTotal),
    latestInvoiceDate,
    mostRecentPaymentDate,
    collectionRate,
    paymentStatusLabel,
  };
}

/**
 * Computes combined consolidated metrics directly from deduplicated filtered invoices (zero double-counting).
 */
export function computeCombinedMetrics(
  filteredInvoices: Invoice[],
  selectedCompanyCount: number,
  expenses: Expense[],
  selectedCompanies: CompanyOption[],
  filters: CompanyFilterState
): CombinedAnalytics {
  const unique = deduplicateInvoices(filteredInvoices);
  const today = new Date();

  let paidCount = 0;
  let openCount = 0;
  let partialCount = 0;
  let overdueCount = 0;
  let subtotalAmount = 0;
  let totalInvoiceValue = 0;
  let amountCollected = 0;
  let outstandingAmount = 0;
  let taxTotal = 0;
  let taxCollectedRealized = 0;
  let taxPending = 0;
  let gstTotal = 0;
  let qstTotal = 0;
  let hstTotal = 0;
  let customTaxTotal = 0;

  for (const inv of unique) {
    if (inv.status === 'PAID') paidCount += 1;
    else if (inv.status === 'PARTIALLY_PAID') partialCount += 1;
    else openCount += 1;

    if (isInvoiceOverdue(inv, today)) overdueCount += 1;

    subtotalAmount += Number(inv.subtotal) || 0;
    totalInvoiceValue += Number(inv.grandTotal) || 0;
    amountCollected += getInvoicePaidAmount(inv);
    outstandingAmount += getInvoiceOutstandingAmount(inv);

    const tax = getInvoiceTaxSplit(inv);
    taxTotal += tax.total;
    taxCollectedRealized += tax.realized;
    taxPending += tax.pending;
    gstTotal += tax.gst;
    qstTotal += tax.qst;
    hstTotal += tax.hst;
    customTaxTotal += tax.custom;
  }

  // Tax paid from expenses matched to selected companies (avoiding double counting across companies)
  const selectedNameSet = new Set(
    selectedCompanies.map((c) => c.companyName.trim().toLowerCase()).filter(Boolean)
  );
  const dateFilteredExpenses = filterExpensesByDate(expenses, filters);
  let taxPaid = 0;
  let matchedExpenseCount = 0;
  const seenExpenseIds = new Set<string>();
  for (const exp of dateFilteredExpenses) {
    if (!exp?.id || seenExpenseIds.has(exp.id)) continue;
    const payeeNorm = (exp.payee || '').trim().toLowerCase();
    if (payeeNorm && selectedNameSet.has(payeeNorm)) {
      seenExpenseIds.add(exp.id);
      matchedExpenseCount += 1;
      taxPaid += Number(exp.taxAmount) || 0;
    }
  }

  const totalInvoices = unique.length;
  const collectionRate =
    totalInvoiceValue > 0 ? Math.min(100, Math.round((amountCollected / totalInvoiceValue) * 100)) : 0;

  return {
    companyCount: selectedCompanyCount,
    totalInvoices,
    sentToVendorCount: totalInvoices,
    paidCount,
    openCount,
    partialCount,
    unpaidCount: openCount + partialCount,
    overdueCount,
    subtotalAmount: round2(subtotalAmount),
    totalInvoiceValue: round2(totalInvoiceValue),
    amountCollected: round2(amountCollected),
    outstandingAmount: round2(outstandingAmount),
    taxTotal: round2(taxTotal),
    taxCollectedRealized: round2(taxCollectedRealized),
    taxPending: round2(taxPending),
    taxPaid: round2(taxPaid),
    matchedExpenseCount,
    gstTotal: round2(gstTotal),
    qstTotal: round2(qstTotal),
    hstTotal: round2(hstTotal),
    customTaxTotal: round2(customTaxTotal),
    collectionRate,
  };
}
