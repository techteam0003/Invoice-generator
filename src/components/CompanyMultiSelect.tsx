import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Building2, ChevronDown, Search, Check, X, CheckCheck } from 'lucide-react';
import { CompanyOption } from '../utils/companyAnalytics';

interface CompanyMultiSelectProps {
  companies: CompanyOption[];
  selectedIds: string[];
  invoiceCountsByCompanyId: Record<string, number>;
  onChange: (nextSelectedIds: string[]) => void;
  placeholder?: string;
}

export const CompanyMultiSelect: React.FC<CompanyMultiSelectProps> = ({
  companies,
  selectedIds,
  invoiceCountsByCompanyId,
  onChange,
  placeholder = 'Select companies...',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.companyName.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
    );
  }, [companies, search]);

  const toggleCompany = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((existingId) => existingId !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleSelectAll = () => {
    onChange(companies.map((c) => c.id));
  };

  const handleClear = () => {
    onChange([]);
  };

  const allSelected = companies.length > 0 && selectedIds.length === companies.length;

  const summaryLabel = useMemo(() => {
    if (selectedIds.length === 0) return placeholder;
    if (allSelected) return `All Companies (${companies.length})`;
    if (selectedIds.length === 1) {
      const found = companies.find((c) => c.id === selectedIds[0]);
      return found ? found.companyName : '1 company selected';
    }
    return `${selectedIds.length} of ${companies.length} companies selected`;
  }, [selectedIds, allSelected, companies, placeholder]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        id="multi-company-select-trigger"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white border rounded-xl text-left text-xs font-semibold transition cursor-pointer shadow-2xs ${
          isOpen
            ? 'border-indigo-500 ring-2 ring-indigo-500/20 text-slate-900'
            : 'border-slate-300 hover:border-slate-400 text-slate-800'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Building2 className={`w-4 h-4 shrink-0 ${selectedIds.length > 0 ? 'text-indigo-600' : 'text-slate-400'}`} />
          <span className="truncate">{summaryLabel}</span>
          {selectedIds.length > 0 && !allSelected && (
            <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-md text-[10px] font-bold shrink-0">
              {selectedIds.length}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selectedIds.length > 0 && (
            <span
              role="button"
              tabIndex={0}
              title="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                handleClear();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  handleClear();
                }
              }}
              className="p-0.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {isOpen && (
        <div
          id="multi-company-select-dropdown"
          className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden min-w-[280px]"
        >
          {/* Search Input */}
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search companies by name or email..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Select All / Clear Actions */}
            <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-200/70 text-[11px]">
              <button
                type="button"
                id="multi-company-select-all-btn"
                onClick={handleSelectAll}
                disabled={allSelected}
                className={`inline-flex items-center gap-1 font-bold px-2 py-1 rounded-md transition cursor-pointer ${
                  allSelected
                    ? 'text-slate-400 cursor-default'
                    : 'text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Select All ({companies.length})</span>
              </button>

              <button
                type="button"
                id="multi-company-clear-btn"
                onClick={handleClear}
                disabled={selectedIds.length === 0}
                className={`font-semibold px-2 py-1 rounded-md transition cursor-pointer ${
                  selectedIds.length === 0
                    ? 'text-slate-300 cursor-default'
                    : 'text-rose-600 hover:bg-rose-50'
                }`}
              >
                Clear Selection
              </button>
            </div>
          </div>

          {/* Company Checkboxes */}
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-50">
            {filteredCompanies.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-400">
                {companies.length === 0
                  ? 'No companies found in the system yet.'
                  : `No companies match "${search}".`}
              </div>
            ) : (
              filteredCompanies.map((comp) => {
                const isChecked = selectedSet.has(comp.id);
                const count = invoiceCountsByCompanyId[comp.id] || 0;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => toggleCompany(comp.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-left transition cursor-pointer ${
                      isChecked ? 'bg-indigo-50/60 hover:bg-indigo-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                          isChecked
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-xs truncate ${isChecked ? 'font-bold text-indigo-950' : 'font-semibold text-slate-800'}`}>
                          {comp.companyName}
                        </p>
                        {(comp.email || comp.address) && (
                          <p className="text-[10px] text-slate-400 truncate">
                            {comp.email || comp.address}
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        count > 0
                          ? isChecked
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-600'
                          : 'bg-slate-50 text-slate-300'
                      }`}
                      title={`${count} invoice(s)`}
                    >
                      {count} inv
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-medium">
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md font-bold transition cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
