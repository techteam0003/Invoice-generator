import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Eye,
  Download,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Building2,
  RotateCcw,
  FileText,
  Receipt,
  Calendar,
} from 'lucide-react';
import { Invoice } from '../types';
import { formatCurrency, formatDateToDisplay } from '../utils/formatters';
import {
  CompanyFilterState,
  CompanyOption,
  DashboardStatusFilter,
  DrillDownState,
  MONTH_OPTIONS,
  computeInvoiceDueDate,
  filterInvoicesByCriteria,
  getInvoiceMostRecentPaymentDate,
  getInvoiceOutstandingAmount,
  getInvoicePaidAmount,
  getInvoiceTaxSplit,
  isInvoiceOverdue,
  parseSafeDate,
  toIsoDateKey,
} from '../utils/companyAnalytics';
import { CompanyMultiSelect } from './CompanyMultiSelect';

interface CompanyInvoiceDrillDownProps {
  drillDown: DrillDownState;
  allCompanies: CompanyOption[];
  invoices: Invoice[];
  filters: CompanyFilterState;
  availableYears: number[];
  invoiceCountsByCompanyId: Record<string, number>;
  onFiltersChange: (patch: Partial<CompanyFilterState>) => void;
  onUpdateDrillDownCompanyIds: (nextIds: string[]) => void;
  onUpdateDrillDownStatus: (status: DashboardStatusFilter) => void;
  onBack: () => void;
  onViewInvoice: (invoice: Invoice) => void;
  onDownloadInvoice: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onMarkAsPaid?: (invoiceId: string) => void;
}

type SortKey =
  | 'companyName'
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'dueDate'
  | 'subtotal'
  | 'taxAmount'
  | 'grandTotal'
  | 'paidAmount'
  | 'outstandingAmount'
  | 'status'
  | 'paymentDate';

export const CompanyInvoiceDrillDown: React.FC<CompanyInvoiceDrillDownProps> = ({
  drillDown,
  allCompanies,
  invoices,
  filters,
  availableYears,
  invoiceCountsByCompanyId,
  onFiltersChange,
  onUpdateDrillDownCompanyIds,
  onUpdateDrillDownStatus,
  onBack,
  onViewInvoice,
  onDownloadInvoice,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('invoiceDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const today = useMemo(() => new Date(), []);

  // Filter using active drill-down companies & status plus shared date/month/year filters
  const matchedInvoices = useMemo(() => {
    const base = filterInvoicesByCriteria(
      invoices,
      filters,
      allCompanies,
      drillDown.statusFilter,
      drillDown.companyIds
    );

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;

    return base.filter((inv) => {
      const compName = (inv.vendor?.companyName || '').toLowerCase();
      const invNum = (inv.invoiceNumber || '').toLowerCase();
      const notes = (inv.notes || '').toLowerCase();
      const email = (inv.vendor?.email || '').toLowerCase();
      return compName.includes(q) || invNum.includes(q) || notes.includes(q) || email.includes(q);
    });
  }, [invoices, filters, allCompanies, drillDown.statusFilter, drillDown.companyIds, searchQuery]);

  // Precompute derived row metrics once
  const enrichedRows = useMemo(() => {
    return matchedInvoices.map((inv) => {
      const paidAmount = getInvoicePaidAmount(inv);
      const outstandingAmount = getInvoiceOutstandingAmount(inv);
      const taxSplit = getInvoiceTaxSplit(inv);
      const dueDateObj = computeInvoiceDueDate(inv);
      const overdue = isInvoiceOverdue(inv, today);
      const paymentDateRaw = getInvoiceMostRecentPaymentDate(inv);
      const invDateTs = (parseSafeDate(inv.invoiceDate) || parseSafeDate(inv.createdAt))?.getTime() || 0;
      const dueDateTs = dueDateObj?.getTime() || 0;
      const paymentDateTs = paymentDateRaw ? parseSafeDate(paymentDateRaw)?.getTime() || 0 : 0;

      return {
        inv,
        companyName: inv.vendor?.companyName || 'N/A',
        paidAmount,
        outstandingAmount,
        taxSplit,
        dueDateObj,
        overdue,
        paymentDateRaw,
        invDateTs,
        dueDateTs,
        paymentDateTs,
      };
    });
  }, [matchedInvoices, today]);

  const sortedRows = useMemo(() => {
    const copy = [...enrichedRows];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'companyName':
          cmp = a.companyName.localeCompare(b.companyName, undefined, { sensitivity: 'base' });
          break;
        case 'invoiceNumber':
          cmp = (a.inv.invoiceNumber || '').localeCompare(b.inv.invoiceNumber || '', undefined, {
            numeric: true,
            sensitivity: 'base',
          });
          break;
        case 'invoiceDate':
          cmp = a.invDateTs - b.invDateTs;
          break;
        case 'dueDate':
          cmp = a.dueDateTs - b.dueDateTs;
          break;
        case 'subtotal':
          cmp = (a.inv.subtotal || 0) - (b.inv.subtotal || 0);
          break;
        case 'taxAmount':
          cmp = a.taxSplit.total - b.taxSplit.total;
          break;
        case 'grandTotal':
          cmp = (a.inv.grandTotal || 0) - (b.inv.grandTotal || 0);
          break;
        case 'paidAmount':
          cmp = a.paidAmount - b.paidAmount;
          break;
        case 'outstandingAmount':
          cmp = a.outstandingAmount - b.outstandingAmount;
          break;
        case 'status': {
          const rank = (r: typeof a) =>
            r.inv.status === 'PAID' ? 3 : r.overdue ? 0 : r.inv.status === 'PARTIALLY_PAID' ? 2 : 1;
          cmp = rank(a) - rank(b);
          break;
        }
        case 'paymentDate':
          cmp = a.paymentDateTs - b.paymentDateTs;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [enrichedRows, sortKey, sortDir]);

  // Totals for the currently displayed drill-down records
  const totals = useMemo(() => {
    return enrichedRows.reduce(
      (acc, r) => ({
        count: acc.count + 1,
        subtotal: acc.subtotal + (Number(r.inv.subtotal) || 0),
        tax: acc.tax + r.taxSplit.total,
        taxRealized: acc.taxRealized + r.taxSplit.realized,
        grandTotal: acc.grandTotal + (Number(r.inv.grandTotal) || 0),
        paid: acc.paid + r.paidAmount,
        outstanding: acc.outstanding + r.outstandingAmount,
        gst: acc.gst + r.taxSplit.gst,
        qst: acc.qst + r.taxSplit.qst,
        hst: acc.hst + r.taxSplit.hst,
        custom: acc.custom + r.taxSplit.custom,
      }),
      {
        count: 0,
        subtotal: 0,
        tax: 0,
        taxRealized: 0,
        grandTotal: 0,
        paid: 0,
        outstanding: 0,
        gst: 0,
        qst: 0,
        hst: 0,
        custom: 0,
      }
    );
  }, [enrichedRows]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return sortedRows.slice(startIdx, startIdx + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'companyName' || key === 'invoiceNumber' ? 'asc' : 'desc');
    }
    setCurrentPage(1);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-300 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-indigo-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-600 shrink-0" />
    );
  };

  const showPaymentDetailsMode = drillDown.focusMode === 'COLLECTED';
  const showTaxDetailsMode = drillDown.focusMode === 'TAX';

  return (
    <div id="company-drilldown-view" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            id="drilldown-back-to-dashboard-btn"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-lg border border-white/20 transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Overview</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-300 shrink-0" />
              <span className="truncate">{drillDown.title}</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              {drillDown.subtitle ||
                `Showing ${totals.count} invoice(s) across ${drillDown.companyIds.length} selected compan${
                  drillDown.companyIds.length === 1 ? 'y' : 'ies'
                }`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {showPaymentDetailsMode && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              Payment Details View
            </span>
          )}
          {showTaxDetailsMode && (
            <span className="px-2.5 py-1 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/30">
              Tax Breakdown View
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200 border border-white/15 font-mono">
            {totals.count} records
          </span>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 border-b border-slate-200">
        <div className="bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Invoices</p>
          <p className="text-sm font-bold text-slate-900 font-mono mt-0.5 tabular-nums">{totals.count}</p>
        </div>
        <div className="bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Subtotal</p>
          <p className="text-sm font-bold text-slate-900 font-mono mt-0.5 tabular-nums">
            {formatCurrency(totals.subtotal)}
          </p>
        </div>
        <div className="bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Tax (Total / Realized)</p>
          <p className="text-sm font-bold text-indigo-900 font-mono mt-0.5 tabular-nums">
            {formatCurrency(totals.tax)}
          </p>
          <p className="text-[10px] text-slate-500 font-mono">
            Realized: {formatCurrency(totals.taxRealized)}
          </p>
        </div>
        <div className="bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Amount</p>
          <p className="text-sm font-bold text-slate-900 font-mono mt-0.5 tabular-nums">
            {formatCurrency(totals.grandTotal)}
          </p>
        </div>
        <div className="bg-emerald-50/60 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Paid / Collected</p>
          <p className="text-sm font-bold text-emerald-900 font-mono mt-0.5 tabular-nums">
            {formatCurrency(totals.paid)}
          </p>
        </div>
        <div className="bg-amber-50/60 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Outstanding</p>
          <p className="text-sm font-bold text-amber-900 font-mono mt-0.5 tabular-nums">
            {formatCurrency(totals.outstanding)}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 border-b border-slate-200 bg-slate-50/60 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-2.5">
          {/* Search */}
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              id="drilldown-search-input"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search invoice #, company, vendor, notes..."
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
            />
          </div>

          {/* Multi-Company Filter */}
          <div className="lg:col-span-2">
            <CompanyMultiSelect
              companies={allCompanies}
              selectedIds={drillDown.companyIds}
              invoiceCountsByCompanyId={invoiceCountsByCompanyId}
              onChange={(nextIds) => {
                onUpdateDrillDownCompanyIds(nextIds);
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              id="drilldown-status-select"
              value={drillDown.statusFilter}
              onChange={(e) => {
                onUpdateDrillDownStatus(e.target.value as DashboardStatusFilter);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 cursor-pointer"
            >
              <option value="ALL">Status: All</option>
              <option value="PAID">Paid</option>
              <option value="UNPAID">Unpaid (Open + Partial)</option>
              <option value="OPEN">Open</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          </div>

          {/* Reset */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onUpdateDrillDownStatus('ALL');
                onFiltersChange({
                  startDate: '',
                  endDate: '',
                  selectedMonth: 'ALL',
                  selectedYear: 'ALL',
                });
                setCurrentPage(1);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          </div>
        </div>

        {/* Date/Month/Year Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Year
            </label>
            <select
              value={filters.selectedYear}
              onChange={(e) => {
                const v = e.target.value;
                onFiltersChange({ selectedYear: v === 'ALL' ? 'ALL' : parseInt(v, 10) });
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="ALL">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Month
            </label>
            <select
              value={filters.selectedMonth}
              onChange={(e) => {
                const v = e.target.value;
                onFiltersChange({ selectedMonth: v === 'ALL' ? 'ALL' : parseInt(v, 10) });
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="ALL">All Months</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => {
                onFiltersChange({ startDate: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              End Date
            </label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => {
                onFiltersChange({ endDate: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
            />
          </div>
        </div>
      </div>

      {/* Data Table */}
      {paginatedRows.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700">No matching invoices found</p>
          <p className="text-xs text-slate-400 mt-1">
            Try adjusting your selected companies, date range, month, year, or status filter.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto table-scroll-container">
          <table className="w-full text-left text-xs border-collapse min-w-[1160px]">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase tracking-wider text-[10px] font-bold">
                {(
                  [
                    { key: 'companyName', label: 'Company / Vendor', align: 'left' },
                    { key: 'invoiceNumber', label: 'Invoice #', align: 'left' },
                    { key: 'invoiceDate', label: 'Invoice Date', align: 'left' },
                    { key: 'dueDate', label: 'Due Date', align: 'left' },
                    { key: 'subtotal', label: 'Invoice Amt', align: 'right' },
                    { key: 'taxAmount', label: 'Tax Amt', align: 'right' },
                    { key: 'grandTotal', label: 'Total Amt', align: 'right' },
                    { key: 'paidAmount', label: 'Paid Amt', align: 'right' },
                    { key: 'outstandingAmount', label: 'Outstanding', align: 'right' },
                    { key: 'status', label: 'Status', align: 'center' },
                    { key: 'paymentDate', label: 'Payment Date', align: 'left' },
                  ] as Array<{ key: SortKey; label: string; align: 'left' | 'right' | 'center' }>
                ).map((col) => (
                  <th key={col.key} className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-indigo-700 transition cursor-pointer ${
                        col.align === 'right' ? 'justify-end w-full' : col.align === 'center' ? 'justify-center w-full' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </button>
                  </th>
                ))}
                <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRows.map((row) => {
                const { inv, companyName, paidAmount, outstandingAmount, taxSplit, dueDateObj, overdue, paymentDateRaw } =
                  row;
                const hasPaymentRecords = Array.isArray(inv.payments) && inv.payments.length > 0;
                const isExpanded = expandedRowId === inv.id || showPaymentDetailsMode || showTaxDetailsMode;

                return (
                  <React.Fragment key={inv.id}>
                    <tr className="hover:bg-slate-50/80 transition">
                      {/* Company / Vendor Name */}
                      <td className="py-3 px-3 max-w-[200px]">
                        <p className="font-bold text-slate-900 truncate" title={companyName}>
                          {companyName}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {inv.vendor?.email || inv.vendor?.address || 'Vendor record'}
                        </p>
                      </td>

                      {/* Invoice Number */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className="font-mono font-bold text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                        >
                          {inv.invoiceNumber}
                        </button>
                      </td>

                      {/* Invoice Date */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600">
                        {formatDateToDisplay(inv.invoiceDate)}
                      </td>

                      {/* Due Date */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className={`text-[11px] font-medium ${overdue ? 'text-rose-700 font-bold' : 'text-slate-700'}`}>
                          {dueDateObj ? formatDateToDisplay(toIsoDateKey(dueDateObj)) : inv.dueDate || '—'}
                        </div>
                        {inv.dueDate && (
                          <div className="text-[10px] text-slate-400">{inv.dueDate}</div>
                        )}
                      </td>

                      {/* Invoice Amount (Subtotal) */}
                      <td className="py-3 px-3 text-right font-mono text-slate-700 whitespace-nowrap tabular-nums">
                        {formatCurrency(inv.subtotal || 0)}
                      </td>

                      {/* Tax Amount */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-mono font-semibold text-indigo-800 tabular-nums">
                          {formatCurrency(taxSplit.total)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-medium">
                          {inv.taxType === 'QUEBEC' ? 'GST+QST' : inv.taxType} {inv.taxRate}%
                        </div>
                      </td>

                      {/* Total Amount */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {formatCurrency(inv.grandTotal || 0)}
                      </td>

                      {/* Paid Amount */}
                      <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                        {formatCurrency(paidAmount)}
                      </td>

                      {/* Outstanding Amount */}
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                          outstandingAmount > 0.001
                            ? overdue
                              ? 'text-rose-700'
                              : 'text-amber-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(outstandingAmount)}
                      </td>

                      {/* Payment Status */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {inv.status === 'PAID' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            PAID
                          </span>
                        ) : overdue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <AlertTriangle className="w-3 h-3" />
                            OVERDUE
                          </span>
                        ) : inv.status === 'PARTIALLY_PAID' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                            <CreditCard className="w-3 h-3" />
                            PARTIAL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            <Clock className="w-3 h-3" />
                            OPEN
                          </span>
                        )}
                      </td>

                      {/* Payment Date */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 text-[11px]">
                        {paymentDateRaw ? (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-emerald-600" />
                            {formatDateToDisplay(paymentDateRaw)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {!showPaymentDetailsMode && !showTaxDetailsMode && (hasPaymentRecords || taxSplit.total > 0) && (
                            <button
                              type="button"
                              onClick={() => setExpandedRowId(expandedRowId === inv.id ? null : inv.id)}
                              title="Toggle payment & tax details"
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewInvoice(inv)}
                            title="Preview Invoice"
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadInvoice(inv)}
                            title="Download PDF"
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expanded payment & tax details row */}
                    {isExpanded && (hasPaymentRecords || showTaxDetailsMode || showPaymentDetailsMode) && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={12} className="px-4 py-2.5 border-t border-slate-100">
                          <div className="flex flex-col lg:flex-row gap-4 text-[11px]">
                            {/* Tax Breakdown Details */}
                            {(showTaxDetailsMode || expandedRowId === inv.id) && (
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-indigo-50/60 border border-indigo-100 rounded-lg px-3 py-2">
                                <span className="font-bold text-indigo-900">Tax Breakdown:</span>
                                {inv.taxType === 'QUEBEC' ? (
                                  <>
                                    <span className="text-slate-700">
                                      GST (5%): <strong className="font-mono">{formatCurrency(taxSplit.gst)}</strong>
                                    </span>
                                    <span className="text-slate-700">
                                      QST (9.975%): <strong className="font-mono">{formatCurrency(taxSplit.qst)}</strong>
                                    </span>
                                  </>
                                ) : inv.taxType === 'CUSTOM' ? (
                                  <span className="text-slate-700">
                                    Custom ({inv.taxRate}%): <strong className="font-mono">{formatCurrency(taxSplit.custom)}</strong>
                                  </span>
                                ) : (
                                  <span className="text-slate-700">
                                    HST ({inv.taxRate}%): <strong className="font-mono">{formatCurrency(taxSplit.hst)}</strong>
                                  </span>
                                )}
                                <span className="text-emerald-700">
                                  Realized: <strong className="font-mono">{formatCurrency(taxSplit.realized)}</strong>
                                </span>
                                <span className="text-amber-700">
                                  Pending: <strong className="font-mono">{formatCurrency(taxSplit.pending)}</strong>
                                </span>
                              </div>
                            )}

                            {/* Payment Records Details */}
                            {(showPaymentDetailsMode || expandedRowId === inv.id) && (
                              <div className="flex-1 bg-emerald-50/50 border border-emerald-100 rounded-lg px-3 py-2">
                                <span className="font-bold text-emerald-900 mr-2">Payment Records:</span>
                                {hasPaymentRecords ? (
                                  <span className="inline-flex flex-wrap gap-x-3 gap-y-1 text-slate-700">
                                    {(inv.payments || []).map((p, idx) => (
                                      <span key={p.id || idx} className="inline-flex items-center gap-1">
                                        <span className="font-mono font-bold text-emerald-800">
                                          {formatCurrency(p.amount)}
                                        </span>
                                        <span className="text-slate-500">
                                          ({p.method}
                                          {p.date ? ` • ${formatDateToDisplay(p.date)}` : ''}
                                          {p.reference ? ` • Ref: ${p.reference}` : ''})
                                        </span>
                                      </span>
                                    ))}
                                  </span>
                                ) : paidAmount > 0 ? (
                                  <span className="text-slate-700">
                                    Marked PAID: <strong className="font-mono text-emerald-800">{formatCurrency(paidAmount)}</strong>
                                    {paymentDateRaw ? ` on ${formatDateToDisplay(paymentDateRaw)}` : ''}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 italic">No payments recorded yet</span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Bar */}
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600">
          <span>
            Showing{' '}
            <strong className="text-slate-900">
              {sortedRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, sortedRows.length)}
            </strong>{' '}
            of <strong className="text-slate-900">{sortedRows.length}</strong> invoices
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="ml-2 px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold cursor-pointer"
          >
            <option value={10}>10 / page</option>
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage(1)}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-3 py-1 font-semibold text-slate-700">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage(totalPages)}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
