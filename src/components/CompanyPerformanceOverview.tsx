import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  FileText,
  Send,
  CheckCircle2,
  Clock,
  CreditCard,
  AlertTriangle,
  DollarSign,
  Landmark,
  Receipt,
  Calendar,
  ArrowUpRight,
  Search,
  Layers,
  Filter,
} from 'lucide-react';
import { Invoice, Vendor, Expense } from '../types';
import { formatCurrency, formatDateToDisplay } from '../utils/formatters';
import {
  CompanyFilterState,
  CompanyMetrics,
  DashboardStatusFilter,
  DrillDownFocusMode,
  DrillDownState,
  MONTH_OPTIONS,
  buildCompanyOptions,
  computeCombinedMetrics,
  computeCompanyMetrics,
  deduplicateInvoices,
  filterInvoicesByCriteria,
  getAvailableYears,
  invoiceBelongsToCompany,
} from '../utils/companyAnalytics';
import { CompanyMultiSelect } from './CompanyMultiSelect';
import { CompanyInvoiceDrillDown } from './CompanyInvoiceDrillDown';

const STORAGE_KEY = 'company_perf_overview_filters_v1';

interface CompanyPerformanceOverviewProps {
  invoices: Invoice[];
  vendors: Vendor[];
  expenses?: Expense[];
  onViewInvoice: (invoice: Invoice) => void;
  onDownloadInvoice: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onMarkAsPaid?: (invoiceId: string) => void;
}

type CardSortOption = 'amount-desc' | 'outstanding-desc' | 'count-desc' | 'name-asc';

interface StoredFilterPayload {
  filters: CompanyFilterState;
  explicitlyCleared?: boolean;
}

function loadStoredState(): StoredFilterPayload | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.filters) {
      const f = parsed.filters as Partial<CompanyFilterState>;
      return {
        explicitlyCleared: Boolean(parsed.explicitlyCleared),
        filters: {
          selectedCompanyIds: Array.isArray(f.selectedCompanyIds) ? f.selectedCompanyIds : [],
          startDate: typeof f.startDate === 'string' ? f.startDate : '',
          endDate: typeof f.endDate === 'string' ? f.endDate : '',
          selectedMonth:
            typeof f.selectedMonth === 'number' && f.selectedMonth >= 0 && f.selectedMonth <= 11
              ? f.selectedMonth
              : 'ALL',
          selectedYear:
            typeof f.selectedYear === 'number' && f.selectedYear > 1900 ? f.selectedYear : 'ALL',
          statusFilter:
            f.statusFilter &&
            ['ALL', 'PAID', 'OPEN', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE'].includes(f.statusFilter)
              ? f.statusFilter
              : 'ALL',
        },
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveStoredState(payload: StoredFilterPayload): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }
}

export const CompanyPerformanceOverview: React.FC<CompanyPerformanceOverviewProps> = ({
  invoices,
  vendors,
  expenses = [],
  onViewInvoice,
  onDownloadInvoice,
  onEditInvoice,
  onMarkAsPaid,
}) => {
  const uniqueInvoices = useMemo(() => deduplicateInvoices(invoices || []), [invoices]);
  const allCompanies = useMemo(
    () => buildCompanyOptions(vendors || [], uniqueInvoices),
    [vendors, uniqueInvoices]
  );
  const availableYears = useMemo(() => getAvailableYears(uniqueInvoices), [uniqueInvoices]);

  const storedRef = useRef<StoredFilterPayload | null>(null);
  if (storedRef.current === null) {
    storedRef.current = loadStoredState() || {
      explicitlyCleared: false,
      filters: {
        selectedCompanyIds: [],
        startDate: '',
        endDate: '',
        selectedMonth: 'ALL',
        selectedYear: 'ALL',
        statusFilter: 'ALL',
      },
    };
  }

  const hasInitializedSelectionRef = useRef<boolean>(
    Boolean(
      storedRef.current.explicitlyCleared ||
        storedRef.current.filters.selectedCompanyIds.length > 0
    )
  );

  const [filters, setFilters] = useState<CompanyFilterState>(storedRef.current.filters);
  const [explicitlyCleared, setExplicitlyCleared] = useState<boolean>(
    Boolean(storedRef.current.explicitlyCleared)
  );
  const [drillDown, setDrillDown] = useState<DrillDownState | null>(null);
  const [cardSort, setCardSort] = useState<CardSortOption>('amount-desc');
  const [cardSearch, setCardSearch] = useState<string>('');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);

  // Select all companies on first load when no prior stored selection exists
  useEffect(() => {
    if (!hasInitializedSelectionRef.current && allCompanies.length > 0) {
      hasInitializedSelectionRef.current = true;
      setFilters((prev) => ({
        ...prev,
        selectedCompanyIds: allCompanies.map((c) => c.id),
      }));
      setExplicitlyCleared(false);
    }
  }, [allCompanies]);

  // Persist filters to sessionStorage
  useEffect(() => {
    saveStoredState({ filters, explicitlyCleared });
  }, [filters, explicitlyCleared]);

  // Keep valid company IDs in sync if vendors are removed (only when companies are loaded)
  const validSelectedIds = useMemo(() => {
    if (allCompanies.length === 0) return [];
    const validSet = new Set(allCompanies.map((c) => c.id));
    return filters.selectedCompanyIds.filter((id) => validSet.has(id));
  }, [allCompanies, filters.selectedCompanyIds]);

  const effectiveFilters = useMemo<CompanyFilterState>(
    () => ({ ...filters, selectedCompanyIds: validSelectedIds }),
    [filters, validSelectedIds]
  );

  // Invoice counts per company (unfiltered by status/date, for dropdown badge context)
  const invoiceCountsByCompanyId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of allCompanies) {
      counts[c.id] = 0;
    }
    for (const inv of uniqueInvoices) {
      for (const c of allCompanies) {
        if (invoiceBelongsToCompany(inv, c)) {
          counts[c.id] = (counts[c.id] || 0) + 1;
          break;
        }
      }
    }
    return counts;
  }, [allCompanies, uniqueInvoices]);

  const selectedCompanies = useMemo(() => {
    const idSet = new Set(validSelectedIds);
    return allCompanies.filter((c) => idSet.has(c.id));
  }, [allCompanies, validSelectedIds]);

  // Invoices filtered by all active criteria (company + date + month + year + status)
  const filteredInvoices = useMemo(
    () => filterInvoicesByCriteria(uniqueInvoices, effectiveFilters, allCompanies),
    [uniqueInvoices, effectiveFilters, allCompanies]
  );

  // Combined analytics for all selected companies
  const combined = useMemo(
    () =>
      computeCombinedMetrics(
        filteredInvoices,
        selectedCompanies.length,
        expenses || [],
        selectedCompanies,
        effectiveFilters
      ),
    [filteredInvoices, selectedCompanies, expenses, effectiveFilters]
  );

  // Individual company metrics
  const companyMetricsList = useMemo<CompanyMetrics[]>(() => {
    return selectedCompanies.map((company) =>
      computeCompanyMetrics(company, filteredInvoices, expenses || [], effectiveFilters)
    );
  }, [selectedCompanies, filteredInvoices, expenses, effectiveFilters]);

  // Filter & sort displayed company cards
  const displayedCompanyMetrics = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    const list = q
      ? companyMetricsList.filter(
          (m) =>
            m.company.companyName.toLowerCase().includes(q) ||
            (m.company.email || '').toLowerCase().includes(q) ||
            (m.company.address || '').toLowerCase().includes(q)
        )
      : [...companyMetricsList];

    list.sort((a, b) => {
      switch (cardSort) {
        case 'outstanding-desc':
          return b.outstandingAmount - a.outstandingAmount || b.totalAmount - a.totalAmount;
        case 'count-desc':
          return b.totalInvoices - a.totalInvoices || b.totalAmount - a.totalAmount;
        case 'name-asc':
          return a.company.companyName.localeCompare(b.company.companyName, undefined, {
            sensitivity: 'base',
          });
        case 'amount-desc':
        default:
          return b.totalAmount - a.totalAmount || b.totalInvoices - a.totalInvoices;
      }
    });
    return list;
  }, [companyMetricsList, cardSearch, cardSort]);

  const handleFiltersPatch = (patch: Partial<CompanyFilterState>) => {
    if (patch.selectedCompanyIds !== undefined) {
      hasInitializedSelectionRef.current = true;
      setExplicitlyCleared(patch.selectedCompanyIds.length === 0);
    }
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleResetFilters = () => {
    hasInitializedSelectionRef.current = true;
    setExplicitlyCleared(false);
    setCardSearch('');
    setFilters({
      selectedCompanyIds: allCompanies.map((c) => c.id),
      startDate: '',
      endDate: '',
      selectedMonth: 'ALL',
      selectedYear: 'ALL',
      statusFilter: 'ALL',
    });
  };

  const hasActivePeriodOrStatusFilter =
    filters.startDate !== '' ||
    filters.endDate !== '' ||
    filters.selectedMonth !== 'ALL' ||
    filters.selectedYear !== 'ALL' ||
    filters.statusFilter !== 'ALL';

  const openDrillDown = (
    companyIds: string[],
    focusMode: DrillDownFocusMode,
    statusOverride: DashboardStatusFilter,
    title: string,
    subtitle?: string
  ) => {
    if (companyIds.length === 0) return;
    const effectiveStatus =
      statusOverride === 'ALL' && filters.statusFilter !== 'ALL'
        ? filters.statusFilter
        : statusOverride;
    setDrillDown({
      companyIds,
      statusFilter: effectiveStatus,
      focusMode,
      title,
      subtitle,
    });
  };

  const formatPeriodSubtitle = (): string => {
    const parts: string[] = [];
    if (filters.selectedYear !== 'ALL') parts.push(`Year ${filters.selectedYear}`);
    if (filters.selectedMonth !== 'ALL') {
      const m = MONTH_OPTIONS.find((opt) => opt.value === filters.selectedMonth);
      if (m) parts.push(m.label);
    }
    if (filters.startDate || filters.endDate) {
      const s = filters.startDate ? formatDateToDisplay(filters.startDate) : 'Start';
      const e = filters.endDate ? formatDateToDisplay(filters.endDate) : 'Today';
      parts.push(`${s} – ${e}`);
    }
    return parts.length > 0 ? parts.join(' • ') : 'All Dates';
  };

  const getStatusBadgeClasses = (label: CompanyMetrics['paymentStatusLabel']) => {
    switch (label) {
      case 'Settled':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Overdue':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'Partial':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Awaiting':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-500 border-slate-200';
    }
  };

  // Render Drill-Down View when active
  if (drillDown) {
    return (
      <CompanyInvoiceDrillDown
        drillDown={drillDown}
        allCompanies={allCompanies}
        invoices={uniqueInvoices}
        filters={effectiveFilters}
        availableYears={availableYears}
        invoiceCountsByCompanyId={invoiceCountsByCompanyId}
        onFiltersChange={handleFiltersPatch}
        onUpdateDrillDownCompanyIds={(nextIds) =>
          setDrillDown((prev) => (prev ? { ...prev, companyIds: nextIds } : null))
        }
        onUpdateDrillDownStatus={(nextStatus) =>
          setDrillDown((prev) => (prev ? { ...prev, statusFilter: nextStatus } : null))
        }
        onBack={() => setDrillDown(null)}
        onViewInvoice={onViewInvoice}
        onDownloadInvoice={onDownloadInvoice}
        onEditInvoice={onEditInvoice}
        onMarkAsPaid={onMarkAsPaid}
      />
    );
  }

  const activeTaxBreakdownLabel = (
    gst: number,
    qst: number,
    hst: number,
    custom: number
  ): string => {
    const parts: string[] = [];
    if (gst > 0) parts.push(`GST ${formatCurrency(gst)}`);
    if (qst > 0) parts.push(`QST ${formatCurrency(qst)}`);
    if (hst > 0) parts.push(`HST ${formatCurrency(hst)}`);
    if (custom > 0) parts.push(`Custom ${formatCurrency(custom)}`);
    return parts.length > 0 ? parts.join(' • ') : 'No tax recorded';
  };

  return (
    <section
      id="company-performance-overview"
      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
    >
      {/* Section Header */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Company Performance Overview
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                {selectedCompanies.length} / {allCompanies.length} Selected
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Compare multi-company billing, collections, overdue balances, and tax metrics •{' '}
              {formatPeriodSubtitle()}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            id="company-overview-reset-btn"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
          <button
            type="button"
            id="company-overview-collapse-btn"
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-lg text-xs font-semibold transition cursor-pointer"
            title={isCollapsed ? 'Expand section' : 'Collapse section'}
          >
            {isCollapsed ? (
              <>
                <ChevronDown className="w-4 h-4" />
                <span className="hidden sm:inline">Expand</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-4 h-4" />
                <span className="hidden sm:inline">Collapse</span>
              </>
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-5 space-y-5">
          {/* Unified Filter Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <Filter className="w-3.5 h-3.5 text-indigo-600" />
              <span>Dashboard Filters</span>
              {hasActivePeriodOrStatusFilter && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">
                  Active
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              {/* Company Multi-Select */}
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Companies (Multi-Select)
                </label>
                <CompanyMultiSelect
                  companies={allCompanies}
                  selectedIds={validSelectedIds}
                  invoiceCountsByCompanyId={invoiceCountsByCompanyId}
                  onChange={(nextIds) => handleFiltersPatch({ selectedCompanyIds: nextIds })}
                  placeholder="Select one or more companies..."
                />
              </div>

              {/* Year Filter */}
              <div>
                <label
                  htmlFor="cpo-year-filter"
                  className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Year
                </label>
                <select
                  id="cpo-year-filter"
                  value={filters.selectedYear}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleFiltersPatch({ selectedYear: val === 'ALL' ? 'ALL' : parseInt(val, 10) });
                  }}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                >
                  <option value="ALL">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Month Filter */}
              <div>
                <label
                  htmlFor="cpo-month-filter"
                  className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Month
                </label>
                <select
                  id="cpo-month-filter"
                  value={filters.selectedMonth}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleFiltersPatch({ selectedMonth: val === 'ALL' ? 'ALL' : parseInt(val, 10) });
                  }}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                >
                  <option value="ALL">All Months</option>
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Filter */}
              <div className="lg:col-span-2">
                <label
                  htmlFor="cpo-status-filter"
                  className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Invoice Status
                </label>
                <select
                  id="cpo-status-filter"
                  value={filters.statusFilter}
                  onChange={(e) =>
                    handleFiltersPatch({ statusFilter: e.target.value as DashboardStatusFilter })
                  }
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PAID">Paid</option>
                  <option value="UNPAID">Unpaid / Open (incl. Partial)</option>
                  <option value="OPEN">Open Only</option>
                  <option value="PARTIALLY_PAID">Pending / Partially Paid</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>
            </div>

            {/* Custom Date Range */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1 border-t border-slate-200/70">
              <div>
                <label
                  htmlFor="cpo-start-date"
                  className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Start Date
                </label>
                <input
                  id="cpo-start-date"
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => handleFiltersPatch({ startDate: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="cpo-end-date"
                  className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                >
                  End Date
                </label>
                <input
                  id="cpo-end-date"
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => handleFiltersPatch({ endDate: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="sm:col-span-2 flex items-end justify-start sm:justify-end">
                <p className="text-[11px] text-slate-500">
                  Tip: Click any summary or company metric card below to inspect matching invoices.
                </p>
              </div>
            </div>
          </div>

          {/* Empty State: No Companies Selected */}
          {selectedCompanies.length === 0 ? (
            <div className="py-12 px-6 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-300">
              <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
              <h3 className="text-sm font-bold text-slate-800">No Companies Selected</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {allCompanies.length === 0
                  ? 'Add vendors or create invoices to view company-wise analytics here.'
                  : 'Select one or more companies from the dropdown above to inspect combined and individual analytics.'}
              </p>
              {allCompanies.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleFiltersPatch({ selectedCompanyIds: allCompanies.map((c) => c.id) })
                  }
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-xs transition cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Select All Companies ({allCompanies.length})</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Combined Analytics Summary */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      Combined Analytics Summary ({selectedCompanies.length}{' '}
                      {selectedCompanies.length === 1 ? 'Company' : 'Companies'})
                    </span>
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Collection Rate:{' '}
                    <span className="font-mono font-bold text-emerald-700">
                      {combined.collectionRate}%
                    </span>
                  </span>
                </div>

                {/* Combined Invoice Counts Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'ALL',
                        'ALL',
                        `All Invoices (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Combined records across selected companies`
                      )
                    }
                    className="text-left bg-slate-50 hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>Total Invoices</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 transition" />
                    </div>
                    <p className="text-xl font-bold text-slate-900 font-mono mt-1 tabular-nums">
                      {combined.totalInvoices}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {combined.sentToVendorCount} sent to vendors
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'PAID',
                        'PAID',
                        `Paid Invoices (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Settled invoices`
                      )
                    }
                    className="text-left bg-emerald-50/60 hover:bg-emerald-50 border border-emerald-200 hover:border-emerald-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                      <span>Paid Invoices</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 group-hover:text-emerald-700 transition" />
                    </div>
                    <p className="text-xl font-bold text-emerald-900 font-mono mt-1 tabular-nums">
                      {combined.paidCount}
                    </p>
                    <p className="text-[10px] text-emerald-700 mt-0.5">Fully collected</p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'UNPAID',
                        'UNPAID',
                        `Unpaid / Open Invoices (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Open and partially paid invoices`
                      )
                    }
                    className="text-left bg-amber-50/60 hover:bg-amber-50 border border-amber-200 hover:border-amber-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700">
                      <span>Unpaid / Open</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 group-hover:text-amber-700 transition" />
                    </div>
                    <p className="text-xl font-bold text-amber-900 font-mono mt-1 tabular-nums">
                      {combined.unpaidCount}
                    </p>
                    <p className="text-[10px] text-amber-700 mt-0.5">
                      {combined.openCount} open • {combined.partialCount} partial
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'OVERDUE',
                        'OVERDUE',
                        `Overdue Invoices (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Past computed due date`
                      )
                    }
                    className={`text-left rounded-xl p-3.5 border transition cursor-pointer group ${
                      combined.overdueCount > 0
                        ? 'bg-rose-50/70 hover:bg-rose-50 border-rose-200 hover:border-rose-300'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between text-[11px] font-semibold ${
                        combined.overdueCount > 0 ? 'text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      <span>Overdue Invoices</span>
                      <ArrowUpRight
                        className={`w-3.5 h-3.5 transition ${
                          combined.overdueCount > 0
                            ? 'text-rose-400 group-hover:text-rose-700'
                            : 'text-slate-300 group-hover:text-slate-600'
                        }`}
                      />
                    </div>
                    <p
                      className={`text-xl font-bold font-mono mt-1 tabular-nums ${
                        combined.overdueCount > 0 ? 'text-rose-900' : 'text-slate-700'
                      }`}
                    >
                      {combined.overdueCount}
                    </p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        combined.overdueCount > 0 ? 'text-rose-700' : 'text-slate-400'
                      }`}
                    >
                      Past due terms
                    </p>
                  </button>
                </div>

                {/* Combined Financial Totals Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'ALL',
                        'ALL',
                        `Total Invoice Value (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Complete invoice ledger`
                      )
                    }
                    className="text-left bg-white hover:bg-indigo-50/40 border border-slate-200 hover:border-indigo-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <span className="flex items-center gap-1">
                        <DollarSign className="w-3.5 h-3.5 text-indigo-600" />
                        Total Value
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600" />
                    </div>
                    <p className="text-lg font-bold text-slate-900 font-mono mt-1 tabular-nums truncate">
                      {formatCurrency(combined.totalInvoiceValue)}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                      Subtotal: {formatCurrency(combined.subtotalAmount)}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'COLLECTED',
                        'ALL',
                        `Payment Transactions (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Collected amounts & payment details`
                      )
                    }
                    className="text-left bg-white hover:bg-emerald-50/60 border border-emerald-200 hover:border-emerald-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Collected
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 group-hover:text-emerald-700" />
                    </div>
                    <p className="text-lg font-bold text-emerald-900 font-mono mt-1 tabular-nums truncate">
                      {formatCurrency(combined.amountCollected)}
                    </p>
                    <p className="text-[10px] text-emerald-700 mt-0.5">Click for payment records</p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'OUTSTANDING',
                        'UNPAID',
                        `Outstanding Balance (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Remaining unpaid balances`
                      )
                    }
                    className="text-left bg-white hover:bg-amber-50/60 border border-amber-200 hover:border-amber-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Outstanding
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 group-hover:text-amber-700" />
                    </div>
                    <p className="text-lg font-bold text-amber-900 font-mono mt-1 tabular-nums truncate">
                      {formatCurrency(combined.outstandingAmount)}
                    </p>
                    <p className="text-[10px] text-amber-700 mt-0.5">
                      {combined.unpaidCount} invoice(s) due
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openDrillDown(
                        validSelectedIds,
                        'TAX',
                        'ALL',
                        `Tax Collected Breakdown (${selectedCompanies.length} Selected)`,
                        `${formatPeriodSubtitle()} • Itemized GST / QST / HST / Custom`
                      )
                    }
                    className="text-left bg-indigo-50/50 hover:bg-indigo-50 border border-indigo-200 hover:border-indigo-300 rounded-xl p-3.5 transition cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                      <span className="flex items-center gap-1">
                        <Landmark className="w-3.5 h-3.5" />
                        Tax Collected
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400 group-hover:text-indigo-700" />
                    </div>
                    <p className="text-lg font-bold text-indigo-950 font-mono mt-1 tabular-nums truncate">
                      {formatCurrency(combined.taxTotal)}
                    </p>
                    <p
                      className="text-[10px] text-indigo-700 mt-0.5 truncate"
                      title={activeTaxBreakdownLabel(
                        combined.gstTotal,
                        combined.qstTotal,
                        combined.hstTotal,
                        combined.customTaxTotal
                      )}
                    >
                      Realized: {formatCurrency(combined.taxCollectedRealized)}
                    </p>
                  </button>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <span className="flex items-center gap-1">
                        <Receipt className="w-3.5 h-3.5 text-rose-600" />
                        Tax Paid
                      </span>
                    </div>
                    <p className="text-lg font-bold text-slate-900 font-mono mt-1 tabular-nums truncate">
                      {formatCurrency(combined.taxPaid)}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                      {combined.matchedExpenseCount > 0
                        ? `From ${combined.matchedExpenseCount} matched expense(s)`
                        : 'Matched by payee name'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Individual Company Cards Section */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Company-Wise Analytics ({displayedCompanyMetrics.length})</span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={cardSearch}
                        onChange={(e) => setCardSearch(e.target.value)}
                        placeholder="Filter cards..."
                        className="pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 w-40 sm:w-48"
                      />
                    </div>
                    <select
                      value={cardSort}
                      onChange={(e) => setCardSort(e.target.value as CardSortOption)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <option value="amount-desc">Sort: Highest Amount</option>
                      <option value="outstanding-desc">Sort: Highest Outstanding</option>
                      <option value="count-desc">Sort: Most Invoices</option>
                      <option value="name-asc">Sort: Name (A–Z)</option>
                    </select>
                  </div>
                </div>

                {displayedCompanyMetrics.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No selected company cards match "{cardSearch}".
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {displayedCompanyMetrics.map((m) => (
                      <div
                        key={m.company.id}
                        className="bg-white rounded-xl border border-slate-200 shadow-2xs hover:shadow-sm hover:border-indigo-200 transition flex flex-col overflow-hidden"
                      >
                        {/* Card Header */}
                        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                openDrillDown(
                                  [m.company.id],
                                  'ALL',
                                  'ALL',
                                  m.company.companyName,
                                  `${formatPeriodSubtitle()} • ${m.totalInvoices} invoice(s)`
                                )
                              }
                              className="text-left group cursor-pointer w-full"
                            >
                              <h4
                                className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition truncate flex items-center gap-1"
                                title={m.company.companyName}
                              >
                                <span className="truncate">{m.company.companyName}</span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 shrink-0" />
                              </h4>
                            </button>
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {m.company.email || m.company.address || 'Active company record'}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${getStatusBadgeClasses(
                              m.paymentStatusLabel
                            )}`}
                          >
                            {m.paymentStatusLabel}
                          </span>
                        </div>

                        {/* Collection Progress Bar */}
                        <div className="px-4 pt-3 pb-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold mb-1">
                            <span className="text-slate-500">Collection Progress</span>
                            <span className="font-mono font-bold text-slate-700">
                              {m.collectionRate}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                m.collectionRate >= 100
                                  ? 'bg-emerald-500'
                                  : m.overdueCount > 0
                                    ? 'bg-rose-500'
                                    : m.collectionRate > 0
                                      ? 'bg-blue-500'
                                      : 'bg-slate-300'
                              }`}
                              style={{ width: `${m.collectionRate}%` }}
                            />
                          </div>
                        </div>

                        {m.totalInvoices === 0 ? (
                          <div className="px-4 py-6 text-center flex-1 flex flex-col items-center justify-center">
                            <FileText className="w-7 h-7 text-slate-200 mb-1.5" />
                            <p className="text-xs font-semibold text-slate-500">
                              No invoices match current filters
                            </p>
                            {m.taxPaid > 0 && (
                              <p className="text-[10px] text-slate-400 mt-1 font-mono">
                                Matched Expense Tax Paid: {formatCurrency(m.taxPaid)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="px-4 pb-3 space-y-3 flex-1">
                            {/* A. Invoice Statistics Grid */}
                            <div className="grid grid-cols-3 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'ALL',
                                    'ALL',
                                    `${m.company.companyName} — All Invoices`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="p-2 rounded-lg bg-slate-50 hover:bg-indigo-50 border border-slate-100 hover:border-indigo-200 text-left transition cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase text-slate-500 flex items-center gap-0.5">
                                  <FileText className="w-2.5 h-2.5" /> Total
                                </span>
                                <span className="block text-sm font-bold font-mono text-slate-900 mt-0.5">
                                  {m.totalInvoices}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'ALL',
                                    'ALL',
                                    `${m.company.companyName} — Sent Invoices`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="p-2 rounded-lg bg-slate-50 hover:bg-indigo-50 border border-slate-100 hover:border-indigo-200 text-left transition cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase text-slate-500 flex items-center gap-0.5">
                                  <Send className="w-2.5 h-2.5" /> Sent
                                </span>
                                <span className="block text-sm font-bold font-mono text-slate-900 mt-0.5">
                                  {m.sentToVendorCount}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'PAID',
                                    'PAID',
                                    `${m.company.companyName} — Paid Invoices`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="p-2 rounded-lg bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-100 text-left transition cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase text-emerald-700 flex items-center gap-0.5">
                                  <CheckCircle2 className="w-2.5 h-2.5" /> Paid
                                </span>
                                <span className="block text-sm font-bold font-mono text-emerald-900 mt-0.5">
                                  {m.paidCount}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'UNPAID',
                                    'UNPAID',
                                    `${m.company.companyName} — Unpaid / Open`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="p-2 rounded-lg bg-amber-50/70 hover:bg-amber-100/70 border border-amber-100 text-left transition cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase text-amber-700 flex items-center gap-0.5">
                                  <Clock className="w-2.5 h-2.5" /> Unpaid
                                </span>
                                <span className="block text-sm font-bold font-mono text-amber-900 mt-0.5">
                                  {m.unpaidCount}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'PARTIALLY_PAID',
                                    'PARTIALLY_PAID',
                                    `${m.company.companyName} — Pending / Partial`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="p-2 rounded-lg bg-blue-50/70 hover:bg-blue-100/70 border border-blue-100 text-left transition cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase text-blue-700 flex items-center gap-0.5">
                                  <CreditCard className="w-2.5 h-2.5" /> Pending
                                </span>
                                <span className="block text-sm font-bold font-mono text-blue-900 mt-0.5">
                                  {m.partialCount}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'OVERDUE',
                                    'OVERDUE',
                                    `${m.company.companyName} — Overdue Invoices`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                                  m.overdueCount > 0
                                    ? 'bg-rose-50 hover:bg-rose-100 border-rose-200'
                                    : 'bg-slate-50 hover:bg-slate-100 border-slate-100'
                                }`}
                              >
                                <span
                                  className={`text-[9px] font-bold uppercase flex items-center gap-0.5 ${
                                    m.overdueCount > 0 ? 'text-rose-700' : 'text-slate-400'
                                  }`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" /> Overdue
                                </span>
                                <span
                                  className={`block text-sm font-bold font-mono mt-0.5 ${
                                    m.overdueCount > 0 ? 'text-rose-900' : 'text-slate-500'
                                  }`}
                                >
                                  {m.overdueCount}
                                </span>
                              </button>
                            </div>

                            {/* B. Financial Overview */}
                            <div className="bg-slate-50/80 rounded-lg border border-slate-100 p-2.5 space-y-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'ALL',
                                    'ALL',
                                    `${m.company.companyName} — Total Amount`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="w-full flex items-center justify-between hover:text-indigo-700 transition cursor-pointer"
                              >
                                <span className="text-slate-500 font-medium">Total Amount</span>
                                <span className="font-mono font-bold text-slate-900 tabular-nums">
                                  {formatCurrency(m.totalAmount)}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'COLLECTED',
                                    'ALL',
                                    `${m.company.companyName} — Payment Records`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="w-full flex items-center justify-between hover:text-emerald-800 transition cursor-pointer"
                              >
                                <span className="text-emerald-700 font-medium">Collected</span>
                                <span className="font-mono font-bold text-emerald-800 tabular-nums">
                                  {formatCurrency(m.collectedAmount)}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openDrillDown(
                                    [m.company.id],
                                    'OUTSTANDING',
                                    'UNPAID',
                                    `${m.company.companyName} — Outstanding Balance`,
                                    formatPeriodSubtitle()
                                  )
                                }
                                className="w-full flex items-center justify-between hover:text-amber-800 transition cursor-pointer"
                              >
                                <span className="text-amber-700 font-medium">Outstanding</span>
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    m.outstandingAmount > 0.001 ? 'text-amber-800' : 'text-slate-400'
                                  }`}
                                >
                                  {formatCurrency(m.outstandingAmount)}
                                </span>
                              </button>

                              <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openDrillDown(
                                      [m.company.id],
                                      'TAX',
                                      'ALL',
                                      `${m.company.companyName} — Tax Breakdown`,
                                      formatPeriodSubtitle()
                                    )
                                  }
                                  className="w-full flex items-center justify-between hover:text-indigo-800 transition cursor-pointer"
                                >
                                  <span className="text-indigo-700 font-medium">
                                    Tax Collected (Realized)
                                  </span>
                                  <span className="font-mono font-bold text-indigo-900 tabular-nums">
                                    {formatCurrency(m.taxCollectedRealized)}
                                  </span>
                                </button>
                                <div className="flex items-center justify-between text-[10px] text-slate-500">
                                  <span>Total Invoiced Tax</span>
                                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                    {formatCurrency(m.taxTotal)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-slate-500">
                                  <span>Tax Paid (Expenses)</span>
                                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                    {formatCurrency(m.taxPaid)}
                                  </span>
                                </div>
                              </div>

                              {/* Tax Type Pills */}
                              {(m.gstTotal > 0 ||
                                m.qstTotal > 0 ||
                                m.hstTotal > 0 ||
                                m.customTaxTotal > 0) && (
                                <div className="flex flex-wrap gap-1 pt-1">
                                  {m.gstTotal > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-[9px] font-mono font-bold">
                                      GST {formatCurrency(m.gstTotal)}
                                    </span>
                                  )}
                                  {m.qstTotal > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100 text-[9px] font-mono font-bold">
                                      QST {formatCurrency(m.qstTotal)}
                                    </span>
                                  )}
                                  {m.hstTotal > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 text-[9px] font-mono font-bold">
                                      HST {formatCurrency(m.hstTotal)}
                                    </span>
                                  )}
                                  {m.customTaxTotal > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-mono font-bold">
                                      Custom {formatCurrency(m.customTaxTotal)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* C. Card Footer Metadata */}
                        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span className="inline-flex items-center gap-1 truncate">
                            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              Latest:{' '}
                              <strong className="text-slate-700">
                                {m.latestInvoiceDate ? formatDateToDisplay(m.latestInvoiceDate) : '—'}
                              </strong>
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 truncate">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                            <span>
                              Paid:{' '}
                              <strong className="text-slate-700">
                                {m.mostRecentPaymentDate
                                  ? formatDateToDisplay(m.mostRecentPaymentDate)
                                  : '—'}
                              </strong>
                            </span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
