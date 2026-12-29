import JSZip from 'jszip';
import jsPDF from 'jspdf';
import { toJpeg, toPng } from 'html-to-image';
import { Invoice } from '../types';
import { MASTER_COMPANY_INFO } from '../constants/companyInfo';
import { deduplicateInvoices, parseSafeDate, toIsoDateKey } from './companyAnalytics';

export interface FailedInvoiceEntry {
  invoiceId: string;
  invoiceNumber: string;
  companyName: string;
  reason: string;
}

export interface BulkZipProgress {
  phase: 'rendering' | 'packaging' | 'downloading' | 'done' | 'cancelled';
  currentIndex: number;
  total: number;
  succeeded: number;
  failed: number;
  percent: number;
  currentInvoiceLabel: string;
}

export interface BulkZipResult {
  total: number;
  succeeded: number;
  failedItems: FailedInvoiceEntry[];
  cancelled: boolean;
  zipFilename: string;
  zipSizeBytes: number;
}

/**
 * Strips accents and OS/ZIP-unsafe characters to produce a clean, portable folder or file segment.
 */
export function sanitizePathSegment(
  raw: string | undefined | null,
  fallback: string,
  maxLength = 60
): string {
  const input = (raw || '').toString().trim();
  if (!input) return fallback;

  const ascii = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Replace illegal filename/path chars and control chars
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    // Replace spaces and punctuation clusters cleanly while keeping hyphens and alphanumerics
    .replace(/[\s,;&()[\]{}!@#$%^+='`~]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');

  const trimmed = ascii.slice(0, maxLength).replace(/^[_.-]+|[_.-]+$/g, '');
  return trimmed || fallback;
}

/**
 * Returns the sanitized folder name inside the ZIP for a given invoice's company/vendor.
 */
export function getCompanyFolderName(invoice: Invoice): string {
  return sanitizePathSegment(invoice.vendor?.companyName, 'Unassigned_Company', 60);
}

/**
 * Returns YYYY-MM-DD formatted invoice date string for filenames.
 */
function getSafeFilenameDate(invoice: Invoice): string {
  const d = parseSafeDate(invoice.invoiceDate) || parseSafeDate(invoice.createdAt);
  if (d) return toIsoDateKey(d);
  return toIsoDateKey(new Date());
}

/**
 * Formats an invoice PDF filename matching:
 * CompanyName_InvoiceNumber_VendorName_Date.pdf
 */
export function buildInvoicePdfFilename(
  invoice: Invoice,
  issuingCompanyName: string = MASTER_COMPANY_INFO.name
): string {
  const companySeg = sanitizePathSegment(issuingCompanyName, 'Company', 36);
  const invSeg = sanitizePathSegment(invoice.invoiceNumber, 'INV', 32);
  const vendorSeg = sanitizePathSegment(invoice.vendor?.companyName, 'Vendor', 40);
  const dateSeg = getSafeFilenameDate(invoice);
  return `${companySeg}_${invSeg}_${vendorSeg}_${dateSeg}.pdf`;
}

/**
 * Ensures no duplicate filename overwrites an existing entry inside the same ZIP folder.
 */
export function resolveUniqueZipPath(
  folder: string,
  filename: string,
  usedPathsLower: Set<string>
): { folder: string; uniqueFilename: string; fullPath: string } {
  const baseExtIndex = filename.toLowerCase().lastIndexOf('.pdf');
  const stem = baseExtIndex > 0 ? filename.slice(0, baseExtIndex) : filename;
  const ext = baseExtIndex > 0 ? filename.slice(baseExtIndex) : '.pdf';

  let counter = 1;
  let candidateFilename = filename;
  let fullPath = `${folder}/${candidateFilename}`;

  while (usedPathsLower.has(fullPath.toLowerCase())) {
    counter += 1;
    candidateFilename = `${stem}_${counter}${ext}`;
    fullPath = `${folder}/${candidateFilename}`;
  }

  usedPathsLower.add(fullPath.toLowerCase());
  return { folder, uniqueFilename: candidateFilename, fullPath };
}

/**
 * Waits for browser paint + brief stabilization so fonts/SVGs/borders render identically.
 */
async function waitForRenderStabilization(delayMs = 60): Promise<void> {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  if (delayMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  }
}

/**
 * Captures the mounted MasterInvoiceSheet DOM node into an A4 PDF Blob using the exact
 * same layout/pagination algorithm as the single-invoice PDF generator.
 */
export async function captureElementToPdfBlob(elementId: string): Promise<Blob> {
  const element = document.getElementById(elementId);
  if (!element) {
    throw new Error('Invoice template element not ready for rendering.');
  }

  const renderOptions = {
    quality: 0.92,
    pixelRatio: 2.0,
    backgroundColor: '#ffffff',
    cacheBust: false,
    skipFonts: true,
    filter: () => true,
  };

  let imgData: string;
  let format: 'JPEG' | 'PNG' = 'JPEG';
  try {
    imgData = await toJpeg(element, renderOptions);
    if (imgData.startsWith('data:image/png')) format = 'PNG';
  } catch {
    imgData = await toPng(element, renderOptions);
    format = 'PNG';
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const elementWidth = element.offsetWidth || 800;
  const elementHeight = element.offsetHeight || 1050;
  const imgWidth = pdfWidth;
  const imgHeight = (elementHeight * imgWidth) / elementWidth;

  let heightLeft = imgHeight;
  let position = 0;

  pdf.addImage(imgData, format, 0, position, imgWidth, imgHeight, undefined, 'FAST');
  heightLeft -= pdfHeight;

  while (heightLeft > 4) {
    position = heightLeft - imgHeight;
    pdf.addPage();
    pdf.addImage(imgData, format, 0, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= pdfHeight;
  }

  const blob = pdf.output('blob');
  // Release large base64 string eagerly for browser GC
  imgData = '';
  return blob;
}

/**
 * Triggers a client-side download of a generated Blob and safely cleans up the object URL.
 */
function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 4000);
}

export interface ExportInvoicesToZipOptions {
  invoices: Invoice[];
  elementId: string;
  mountInvoice: (invoice: Invoice) => void;
  shouldCancel: () => boolean;
  onProgress: (progress: BulkZipProgress) => void;
  zipFilename?: string;
}

/**
 * Dynamically renders each deduplicated invoice one at a time using the live MasterInvoiceSheet
 * template, organizes them into company-wise folders inside a single ZIP archive, and triggers download.
 */
export async function exportInvoicesToZip({
  invoices,
  elementId,
  mountInvoice,
  shouldCancel,
  onProgress,
  zipFilename,
}: ExportInvoicesToZipOptions): Promise<BulkZipResult> {
  const uniqueInvoices = deduplicateInvoices(invoices);
  const total = uniqueInvoices.length;
  const finalZipName =
    zipFilename || `Invoices_Download_${toIsoDateKey(new Date())}.zip`;

  if (total === 0) {
    return {
      total: 0,
      succeeded: 0,
      failedItems: [],
      cancelled: false,
      zipFilename: finalZipName,
      zipSizeBytes: 0,
    };
  }

  const zip = new JSZip();
  const usedPathsLower = new Set<string>();
  const failedItems: FailedInvoiceEntry[] = [];
  let succeeded = 0;
  let cancelled = false;

  for (let i = 0; i < total; i++) {
    if (shouldCancel()) {
      cancelled = true;
      break;
    }

    const inv = uniqueInvoices[i];
    const companyLabel = inv.vendor?.companyName || 'Unassigned Company';
    const invLabel = `${inv.invoiceNumber || 'Invoice'} (${companyLabel})`;

    onProgress({
      phase: 'rendering',
      currentIndex: i + 1,
      total,
      succeeded,
      failed: failedItems.length,
      percent: Math.round((i / total) * 88),
      currentInvoiceLabel: invLabel,
    });

    try {
      // Mount single invoice into off-screen MasterInvoiceSheet host
      mountInvoice(inv);
      await waitForRenderStabilization(65);

      if (shouldCancel()) {
        cancelled = true;
        break;
      }

      const pdfBlob = await captureElementToPdfBlob(elementId);
      const folderName = getCompanyFolderName(inv);
      const rawFilename = buildInvoicePdfFilename(inv);
      const { folder, uniqueFilename } = resolveUniqueZipPath(
        folderName,
        rawFilename,
        usedPathsLower
      );

      // Use STORE since JPEG-encoded PDF pages are already compressed (faster & lower memory)
      const folderRef = zip.folder(folder);
      if (folderRef) {
        folderRef.file(uniqueFilename, pdfBlob, {
          binary: true,
          compression: 'STORE',
        });
      } else {
        zip.file(`${folder}/${uniqueFilename}`, pdfBlob, {
          binary: true,
          compression: 'STORE',
        });
      }

      succeeded += 1;
    } catch (err) {
      failedItems.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber || 'N/A',
        companyName: companyLabel,
        reason: err instanceof Error ? err.message : 'PDF rendering failed',
      });
    }

    // Update progress after completing this invoice
    onProgress({
      phase: 'rendering',
      currentIndex: i + 1,
      total,
      succeeded,
      failed: failedItems.length,
      percent: Math.round(((i + 1) / total) * 88),
      currentInvoiceLabel: invLabel,
    });
  }

  if (cancelled) {
    onProgress({
      phase: 'cancelled',
      currentIndex: succeeded + failedItems.length,
      total,
      succeeded,
      failed: failedItems.length,
      percent: 0,
      currentInvoiceLabel: 'Download cancelled.',
    });
    return {
      total,
      succeeded,
      failedItems,
      cancelled: true,
      zipFilename: finalZipName,
      zipSizeBytes: 0,
    };
  }

  if (succeeded === 0) {
    return {
      total,
      succeeded: 0,
      failedItems,
      cancelled: false,
      zipFilename: finalZipName,
      zipSizeBytes: 0,
    };
  }

  // Package ZIP archive
  onProgress({
    phase: 'packaging',
    currentIndex: total,
    total,
    succeeded,
    failed: failedItems.length,
    percent: 90,
    currentInvoiceLabel: 'Organizing company folders & creating ZIP...',
  });

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'STORE',
      streamFiles: true,
    },
    (metadata) => {
      onProgress({
        phase: 'packaging',
        currentIndex: total,
        total,
        succeeded,
        failed: failedItems.length,
        percent: Math.min(99, 90 + Math.round((metadata.percent || 0) * 0.09)),
        currentInvoiceLabel: `Packaging ${metadata.currentFile || finalZipName}...`,
      });
    }
  );

  onProgress({
    phase: 'downloading',
    currentIndex: total,
    total,
    succeeded,
    failed: failedItems.length,
    percent: 100,
    currentInvoiceLabel: 'Starting ZIP download...',
  });

  triggerBlobDownload(zipBlob, finalZipName);

  onProgress({
    phase: 'done',
    currentIndex: total,
    total,
    succeeded,
    failed: failedItems.length,
    percent: 100,
    currentInvoiceLabel: 'ZIP download complete!',
  });

  return {
    total,
    succeeded,
    failedItems,
    cancelled: false,
    zipFilename: finalZipName,
    zipSizeBytes: zipBlob.size,
  };
}

export function formatZipFileSize(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
