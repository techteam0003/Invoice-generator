import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  X,
  Download,
  FolderArchive,
  Filter,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Search,
  ChevronDown,
  ChevronUp,
  Check,
  FileText,
  Folder,
  Square,
  CheckSquare,
} from 'lucide-react';
import { Invoice, Vendor } from '../types';
import { formatCurrency, formatDateToDisplay } from '../utils/formatters';
import {
  CompanyFilterState,
  DashboardStatusFilter,
  MONTH_OPTIONS,
  buildCompanyOptions,
  deduplicateInvoices,
  filterInvoicesByCriteria,
  getAvailableYears,
  invoiceBelongsToCompany,
  isInvoiceOverdue,
} from '../utils/companyAnalytics';
import {
  BulkZipProgress,
  BulkZipResult,
  buildInvoicePdfFilename,
  exportInvoicesToZip,
  formatZipFileSize,
  getCompanyFolderName,
} from '../utils/bulkZipExporter';
import { CompanyMultiSelect } from './CompanyMultiSelect';
import { MasterInvoiceSheet } from './MasterInvoiceSheet';

const BULK_RENDER_ELEMENT_ID = 'bulk-export-invoice-sheet-root';

interface BulkInvoiceDownloadModalProps {
  isOpen: boolean;
  invoices: Invoice[];
  vendors: Vendor[];
  onClose: () => void;
  onShowToast?: (message: string, type?: 'success' | 'info') => void;
}

export const BulkInvoiceDownloadModal: React.FC<BulkInvoiceDownloadModalProps> = ({
  isOpen,
  invoices,
  vendors,
  onClose,
  onShowToast,
}) => {
  const uniqueInvoices = useMemo(() => deduplicateInvoices(invoices || []), [invoices]);
  const allCompanies = useMemo(
    () => buildCompanyOptions(vendors || [], uniqueInvoices),
    [vendors, uniqueInvoices]
  );
  const availableYears = useMemo(() => getAvailableYears(uniqueInvoices), [uniqueInvoices]);

  const [filters, setFilters] = useState<CompanyFilterState>({
    selectedCompanyIds: [],
    startDate: '',
    endDate: '',
    selectedMonth: 'ALL',
    selectedYear: 'ALL',
    statusFilter: 'ALL',
  });

  // Track explicit selection mode when user picks individual invoices
  const [showInvoicePicker, setShowInvoicePicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [hasCustomSelection, setHasCustomSelection] = useState(false);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<BulkZipProgress | null>(null);
  const [result, setResult] = useState<BulkZipResult | null>(null);
  const [renderTarget, setRenderTarget] = useState<Invoice | null>(null);
  const [activeExportLabel, setActiveExportLabel] = useState<string>('');
  const cancelRequestedRef = useRef(false);

  // Initialize selected companies to all when modal opens
  useEffect(() => {
    if (isOpen) {
      setFilters({
        selectedCompanyIds: allCompanies.map((c) => c.id),
        startDate: '',
        endDate: '',
        selectedMonth: 'ALL',
        selectedYear: 'ALL',
        statusFilter: 'ALL',
      });
      setShowInvoicePicker(false);
      setPickerSearch('');
      setSelectedInvoiceIds(new Set());
      setHasCustomSelection(false);
      setProgress(null);
      setResult(null);
      setRenderTarget(null);
      cancelRequestedRef.current = false;
    }
  }, [isOpen, allCompanies]);

  const invoiceCountsByCompanyId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of allCompanies) counts[c.id] = 0;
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

  const filteredInvoices = useMemo(
    () => filterInvoicesByCriteria(uniqueInvoices, filters, allCompanies),
    [uniqueInvoices, filters, allCompanies]
  );

  // Invoices shown inside the specific-invoice selector list
  const pickerInvoices = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return filteredInvoices;
    return filteredInvoices.filter((inv) => {
      const invNum = (inv.invoiceNumber || '').toLowerCase();
      const comp = (inv.vendor?.companyName || '').toLowerCase();
      const dateStr = (inv.invoiceDate || '').toLowerCase();
      return invNum.includes(q) || comp.includes(q) || dateStr.includes(q);
    });
  }, [filteredInvoices, pickerSearch]);

  const selectedFilteredInvoices = useMemo(() => {
    if (!hasCustomSelection) return filteredInvoices;
    return uniqueInvoices.filter((inv) => selectedInvoiceIds.has(inv.id));
  }, [hasCustomSelection, filteredInvoices, uniqueInvoices, selectedInvoiceIds]);

  const filteredFolderCount = useMemo(() => {
    const folders = new Set<string>();
    for (const inv of filteredInvoices) {
      folders.add(getCompanyFolderName(inv).toLowerCase());
    }
    return folders.size;
  }, [filteredInvoices]);

  const allFolderCount = useMemo(() => {
    const folders = new Set<string>();
    for (const inv of uniqueInvoices) {
      folders.add(getCompanyFolderName(inv).toLowerCase());
    }
    return folders.size;
  }, [uniqueInvoices]);

  const samplePath = useMemo(() => {
    const sample = filteredInvoices[0] || uniqueInvoices[0];
    if (!sample) return 'Company_Name/CompanyName_INV-001_VendorName_YYYY-MM-DD.pdf';
    return `${getCompanyFolderName(sample)}/${buildInvoicePdfFilename(sample)}`;
  }, [filteredInvoices, uniqueInvoices]);

  const hasActiveFilter =
    filters.selectedCompanyIds.length !== allCompanies.length ||
    filters.startDate !== '' ||
    filters.endDate !== '' ||
    filters.selectedMonth !== 'ALL' ||
    filters.selectedYear !== 'ALL' ||
    filters.statusFilter !== 'ALL';

  const handleFilterPatch = (patch: Partial<CompanyFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleResetFilters = () => {
    setFilters({
      selectedCompanyIds: allCompanies.map((c) => c.id),
      startDate: '',
      endDate: '',
      selectedMonth: 'ALL',
      selectedYear: 'ALL',
      statusFilter: 'ALL',
    });
    setHasCustomSelection(false);
    setSelectedInvoiceIds(new Set());
    setPickerSearch('');
  };

  const toggleInvoiceSelection = (invoiceId: string) => {
    setSelectedInvoiceIds((prev) => {
      const base = hasCustomSelection
        ? new Set(prev)
        : new Set(filteredInvoices.map((i) => i.id));
      if (base.has(invoiceId)) base.delete(invoiceId);
      else base.add(invoiceId);
      return base;
    });
    setHasCustomSelection(true);
  };

  const selectAllPickerMatches = () => {
    setSelectedInvoiceIds((prev) => {
      const next = hasCustomSelection ? new Set(prev) : new Set<string>();
      for (const inv of pickerInvoices) next.add(inv.id);
      return next;
    });
    setHasCustomSelection(true);
  };

  const clearAllPickerSelection = () => {
    setSelectedInvoiceIds(new Set());
    setHasCustomSelection(true);
  };

  const startExport = async (targetInvoices: Invoice[], label: string, filenamePrefix: string) => {
    if (isExporting || targetInvoices.length === 0) return;

    cancelRequestedRef.current = false;
    setIsExporting(true);
    setResult(null);
    setActiveExportLabel(label);
    setProgress({
      phase: 'rendering',
      currentIndex: 0,
      total: targetInvoices.length,
      succeeded: 0,
      failed: 0,
      percent: 0,
      currentInvoiceLabel: 'Preparing invoice templates...',
    });

    const todayStamp = new Date().toISOString().slice(0, 10);
    const zipFilename = `${filenamePrefix}_${todayStamp}.zip`;

    try {
      const exportResult = await exportInvoicesToZip({
        invoices: targetInvoices,
        elementId: BULK_RENDER_ELEMENT_ID,
        mountInvoice: (invoice) => {
          flushSync(() => {
            setRenderTarget(invoice);
          });
        },
        shouldCancel: () => cancelRequestedRef.current,
        onProgress: (prog) => {
          setProgress(prog);
        },
        zipFilename,
      });

      setResult(exportResult);

      if (exportResult.cancelled) {
        onShowToast?.('Bulk invoice download cancelled.', 'info');
      } else if (exportResult.succeeded > 0) {
        const msg =
          exportResult.failedItems.length > 0
            ? `Downloaded ${exportResult.succeeded} invoice(s) as ZIP (${exportResult.failedItems.length} skipped).`
            : `Downloaded ${exportResult.succeeded} invoice(s) in ${exportResult.zipFilename}!`;
        onShowToast?.(msg, 'success');
      }
    } catch (err) {
      console.error('Bulk ZIP export failed:', err);
      setResult({
        total: targetInvoices.length,
        succeeded: 0,
        failedItems: [
          {
            invoiceId: 'zip-error',
            invoiceNumber: 'Archive',
            companyName: 'ZIP Generator',
            reason: err instanceof Error ? err.message : 'Unexpected error while creating ZIP file',
          },
        ],
        cancelled: false,
        zipFilename,
        zipSizeBytes: 0,
      });
    } finally {
      setIsExporting(false);
      setRenderTarget(null);
    }
  };

  const handleClose = () => {
    if (isExporting) {
      cancelRequestedRef.current = true;
      return;
    }
    onClose();
  };

  if (!isOpen) return null;

  const today = new Date();

  return (
    <>
      {/* Off-screen render host for generating exact MasterInvoiceSheet PDFs */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-14000px',
          top: '0px',
          width: '800px',
          backgroundColor: '#ffffff',
          pointerEvents: 'none',
          zIndex: -1,
          overflow: 'visible',
        }}
      >
        {renderTarget && (
          <MasterInvoiceSheet
            invoice={renderTarget}
            elementId={BULK_RENDER_ELEMENT_ID}
            showStatusBadge={true}
          />
        )}
      </div>

      {/* Modal Overlay */}
      <div
        id="bulk-download-modal-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isExporting) onClose();
        }}
      >
        <div
          id="bulk-download-modal"
          className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 flex items-center justify-center shrink-0">
                <FolderArchive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Download All Invoices (ZIP Archive)
                </h2>
                <p className="text-xs text-slate-300 truncate">
                  Organizes invoice PDFs into company-wise folders using your live master PDF template
                </p>
              </div>
            </div>
            <button
              type="button"
              id="bulk-download-close-btn"
              onClick={handleClose}
              title={isExporting ? 'Cancel export' : 'Close'}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Active Progress View */}
            {isExporting && progress && (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Loader2 className="w-6 h-6 text-indigo-600 animate-spin shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-indigo-950 truncate">
                        {progress.phase === 'rendering' && `Processing ${activeExportLabel}...`}
                        {progress.phase === 'packaging' && 'Creating ZIP archive...'}
                        {progress.phase === 'downloading' && 'Preparing browser download...'}
                      </p>
                      <p className="text-xs text-indigo-700 truncate mt-0.5">
                        {progress.currentInvoiceLabel}
                      </p>
                    </div>
                  </div>
                  <span className="text-lg font-black font-mono text-indigo-800 tabular-nums shrink-0">
                    {progress.percent}%
                  </span>
                </div>

                <div className="w-full h-3 bg-indigo-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full transition-all duration-200"
                    style={{ width: `${Math.max(2, progress.percent)}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-white border border-indigo-100 rounded-lg py-2 px-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Total</p>
                    <p className="text-base font-bold font-mono text-slate-900">{progress.total}</p>
                  </div>
                  <div className="bg-white border border-emerald-200 rounded-lg py-2 px-3">
                    <p className="text-[10px] font-bold uppercase text-emerald-700">Added to ZIP</p>
                    <p className="text-base font-bold font-mono text-emerald-800">
                      {progress.succeeded}
                    </p>
                  </div>
                  <div className="bg-white border border-amber-200 rounded-lg py-2 px-3">
                    <p className="text-[10px] font-bold uppercase text-amber-700">Skipped / Failed</p>
                    <p className="text-base font-bold font-mono text-amber-800">
                      {progress.failed}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <p className="text-[11px] text-slate-500">
                    Keep this tab open while invoices are packaged into your ZIP file.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      cancelRequestedRef.current = true;
                    }}
                    className="px-3.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 rounded-lg text-xs font-bold transition cursor-pointer"
                  >
                    Cancel Download
                  </button>
                </div>
              </div>
            )}

            {/* Completion Summary Report */}
            {!isExporting && result && (
              <div className="space-y-3">
                {result.cancelled ? (
                  <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">Download Cancelled</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        The export was stopped after processing {result.succeeded} of {result.total}{' '}
                        invoice(s). No incomplete ZIP file was saved.
                      </p>
                    </div>
                  </div>
                ) : result.succeeded > 0 ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-emerald-950">
                        ZIP Ready & Download Started!
                      </p>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        <strong className="font-mono">{result.zipFilename}</strong> (
                        {formatZipFileSize(result.zipSizeBytes)}) containing{' '}
                        <strong>{result.succeeded}</strong> of <strong>{result.total}</strong>{' '}
                        invoice PDF(s) organized into company folders.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-rose-900">No PDFs Could Be Exported</p>
                      <p className="text-xs text-rose-700 mt-0.5">
                        Please review the errors below and try again.
                      </p>
                    </div>
                  </div>
                )}

                {result.failedItems.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-amber-100/70 border-b border-amber-200 flex items-center gap-2 text-xs font-bold text-amber-900">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Missing / Unavailable Invoices Report ({result.failedItems.length})
                      </span>
                    </div>
                    <div className="max-h-40 overflow-y-auto divide-y divide-amber-100 text-xs">
                      {result.failedItems.map((entry, idx) => (
                        <div
                          key={`${entry.invoiceId}-${idx}`}
                          className="px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                        >
                          <span className="font-semibold text-amber-950">
                            <span className="font-mono">{entry.invoiceNumber}</span> —{' '}
                            {entry.companyName}
                          </span>
                          <span className="text-[11px] text-amber-800">{entry.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Filters & Preview (always visible when not actively exporting) */}
            {!isExporting && (
              <>
                {/* Optional Filter Controls */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                      <Filter className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Optional Download Filters</span>
                      {hasActiveFilter && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">
                          Active
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-indigo-700 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Filters</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-2.5">
                    <div className="lg:col-span-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Company
                      </label>
                      <CompanyMultiSelect
                        companies={allCompanies}
                        selectedIds={filters.selectedCompanyIds}
                        invoiceCountsByCompanyId={invoiceCountsByCompanyId}
                        onChange={(nextIds) => handleFilterPatch({ selectedCompanyIds: nextIds })}
                        placeholder="Select companies..."
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="bulk-year-filter"
                        className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                      >
                        Year
                      </label>
                      <select
                        id="bulk-year-filter"
                        value={filters.selectedYear}
                        onChange={(e) => {
                          const v = e.target.value;
                          handleFilterPatch({ selectedYear: v === 'ALL' ? 'ALL' : parseInt(v, 10) });
                        }}
                        className="w-full px-2.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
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
                      <label
                        htmlFor="bulk-month-filter"
                        className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                      >
                        Month
                      </label>
                      <select
                        id="bulk-month-filter"
                        value={filters.selectedMonth}
                        onChange={(e) => {
                          const v = e.target.value;
                          handleFilterPatch({
                            selectedMonth: v === 'ALL' ? 'ALL' : parseInt(v, 10),
                          });
                        }}
                        className="w-full px-2.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        <option value="ALL">All Months</option>
                        {MONTH_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
                      <label
                        htmlFor="bulk-status-filter"
                        className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                      >
                        Invoice Status
                      </label>
                      <select
                        id="bulk-status-filter"
                        value={filters.statusFilter}
                        onChange={(e) =>
                          handleFilterPatch({
                            statusFilter: e.target.value as DashboardStatusFilter,
                          })
                        }
                        className="w-full px-2.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1 border-t border-slate-200/70">
                    <div>
                      <label
                        htmlFor="bulk-start-date"
                        className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                      >
                        Start Date
                      </label>
                      <input
                        id="bulk-start-date"
                        type="date"
                        value={filters.startDate}
                        onChange={(e) => handleFilterPatch({ startDate: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="bulk-end-date"
                        className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                      >
                        End Date
                      </label>
                      <input
                        id="bulk-end-date"
                        type="date"
                        value={filters.endDate}
                        onChange={(e) => handleFilterPatch({ endDate: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-end">
                      <div className="w-full flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
                        <span className="text-slate-500">Filtered Match:</span>
                        <span className="font-bold text-slate-900 font-mono">
                          {filteredInvoices.length} invoice(s) • {filteredFolderCount} folder(s)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ZIP Structure Preview */}
                <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl px-4 py-3 text-[11px] text-slate-700 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-indigo-950">
                    <Folder className="w-3.5 h-3.5 text-indigo-600" />
                    <span>ZIP Folder & Filename Structure Preview</span>
                  </div>
                  <p className="font-mono text-[10.5px] text-indigo-900 break-all pl-5">
                    Invoices_Download.zip / {samplePath}
                  </p>
                  <p className="text-[10.5px] text-slate-500 pl-5">
                    Each company gets its own folder. Duplicate filenames are automatically numbered
                    and special characters are sanitized so archives extract cleanly on any device.
                  </p>
                </div>

                {/* Specific Invoice Selection Accordion */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    id="bulk-toggle-picker-btn"
                    onClick={() => setShowInvoicePicker((prev) => !prev)}
                    className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      <span>Select Specific Invoices (Optional)</span>
                      {hasCustomSelection && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                          {selectedInvoiceIds.size} selected
                        </span>
                      )}
                    </span>
                    {showInvoicePicker ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </button>

                  {showInvoicePicker && (
                    <div className="border-t border-slate-200">
                      <div className="p-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={pickerSearch}
                            onChange={(e) => setPickerSearch(e.target.value)}
                            placeholder="Search invoice # or company..."
                            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                          />
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={selectAllPickerMatches}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-indigo-700 hover:bg-indigo-50 font-bold cursor-pointer"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>Select Shown ({pickerInvoices.length})</span>
                          </button>
                          <button
                            type="button"
                            onClick={clearAllPickerSelection}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5" />
                            <span>Clear</span>
                          </button>
                        </div>
                      </div>

                      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {pickerInvoices.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            No invoices match the current filter/search.
                          </div>
                        ) : (
                          pickerInvoices.map((inv) => {
                            const isChecked = hasCustomSelection
                              ? selectedInvoiceIds.has(inv.id)
                              : true;
                            const overdue = isInvoiceOverdue(inv, today);
                            return (
                              <button
                                key={inv.id}
                                type="button"
                                onClick={() => toggleInvoiceSelection(inv.id)}
                                className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-xs transition cursor-pointer ${
                                  isChecked ? 'bg-indigo-50/40 hover:bg-indigo-50' : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <span
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                      isChecked
                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                        : 'bg-white border-slate-300'
                                    }`}
                                  >
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                  <span className="font-mono font-bold text-indigo-700 shrink-0">
                                    {inv.invoiceNumber}
                                  </span>
                                  <span className="font-semibold text-slate-800 truncate">
                                    {inv.vendor?.companyName || 'Unassigned'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="hidden sm:inline text-[11px] text-slate-400">
                                    {formatDateToDisplay(inv.invoiceDate)}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      inv.status === 'PAID'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : overdue
                                          ? 'bg-rose-100 text-rose-800'
                                          : inv.status === 'PARTIALLY_PAID'
                                            ? 'bg-blue-100 text-blue-800'
                                            : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {inv.status === 'PAID'
                                      ? 'PAID'
                                      : overdue
                                        ? 'OVERDUE'
                                        : inv.status === 'PARTIALLY_PAID'
                                          ? 'PARTIAL'
                                          : 'OPEN'}
                                  </span>
                                  <span className="font-mono font-bold text-slate-900 tabular-nums w-20 text-right">
                                    {formatCurrency(inv.grandTotal || 0)}
                                  </span>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
            <div className="text-[11px] text-slate-500">
              Total in database:{' '}
              <strong className="text-slate-800">{uniqueInvoices.length} invoice(s)</strong> across{' '}
              <strong className="text-slate-800">{allFolderCount} company folder(s)</strong>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {!isExporting && (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Close
                  </button>

                  {hasCustomSelection && (
                    <button
                      type="button"
                      id="bulk-download-selected-btn"
                      disabled={selectedFilteredInvoices.length === 0}
                      onClick={() =>
                        startExport(
                          selectedFilteredInvoices,
                          `${selectedFilteredInvoices.length} selected invoice(s)`,
                          'Selected_Invoices_Download'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Selected ({selectedFilteredInvoices.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    id="bulk-download-filtered-btn"
                    disabled={filteredInvoices.length === 0}
                    onClick={() =>
                      startExport(
                        filteredInvoices,
                        `${filteredInvoices.length} filtered invoice(s)`,
                        hasActiveFilter ? 'Filtered_Invoices_Download' : 'Invoices_Download'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Filtered Invoices ({filteredInvoices.length})</span>
                  </button>

                  <button
                    type="button"
                    id="bulk-download-all-btn"
                    disabled={uniqueInvoices.length === 0}
                    onClick={() =>
                      startExport(
                        uniqueInvoices,
                        `all ${uniqueInvoices.length} invoice(s)`,
                        'Invoices_Download'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <FolderArchive className="w-3.5 h-3.5" />
                    <span>Download All Invoices ({uniqueInvoices.length})</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
