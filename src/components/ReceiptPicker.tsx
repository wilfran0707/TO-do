import React, { useEffect, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { formatBytes } from '../utils/imageCompression';

interface ReceiptPickerProps {
  file: File | null;
  onChange: (file: File | null) => void;
  label?: string;
}

/**
 * Dual-option mobile-safe receipt picker:
 * - "Tomar foto": opens rear camera (`capture="environment"`).
 * - "Elegir de galería": NO `capture` attribute so iOS Safari and Android Chrome open Photos/Files.
 * Uses `<label>` + `sr-only` inputs (never `display: none`) for reliable iOS tap handling.
 */
export const ReceiptPicker: React.FC<ReceiptPickerProps> = ({
  file,
  onChange,
  label = 'Comprobante (opcional, se comprime automáticamente)',
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    if (selected) onChange(selected);
    e.target.value = '';
  };

  return (
    <div className="space-y-2.5">
      <p className="block text-xs font-semibold text-muted">{label}</p>

      {file && (
        <div
          data-testid="receipt-preview"
          className="rounded-2xl border border-app bg-[var(--card)] p-2.5 flex items-center gap-3"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Vista previa del comprobante"
              className="w-14 h-14 rounded-xl object-cover shrink-0 border border-app"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
              <ImagePlus className="w-5 h-5 text-accent" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate">{file.name || 'comprobante.jpg'}</p>
            <p className="text-[11px] text-subtle tabular-nums">
              {formatBytes(file.size)} · Se comprimirá al guardar
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Quitar comprobante seleccionado"
            className="min-h-[38px] px-2.5 rounded-xl border border-red-200 dark:border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-300 inline-flex items-center gap-1 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Quitar
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <label className="min-h-[54px] rounded-2xl border border-dashed border-app bg-[var(--card)] px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted cursor-pointer hover:border-[var(--accent)] active:bg-[var(--surface-elevated)] transition">
          <Camera className="w-4 h-4 text-accent shrink-0" />
          <span>{file ? 'Otra foto' : 'Tomar foto'}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="sr-only"
            data-testid="receipt-camera-input"
          />
        </label>

        <label className="min-h-[54px] rounded-2xl border border-dashed border-app bg-[var(--card)] px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted cursor-pointer hover:border-[var(--accent)] active:bg-[var(--surface-elevated)] transition">
          <ImagePlus className="w-4 h-4 text-accent shrink-0" />
          <span>{file ? 'Cambiar' : 'Elegir de galería'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="sr-only"
            data-testid="receipt-gallery-input"
          />
        </label>
      </div>
    </div>
  );
};
