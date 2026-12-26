import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface DeleteTrackerConfirmModalProps {
  trackerName: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteTrackerConfirmModal: React.FC<DeleteTrackerConfirmModalProps> = ({
  trackerName,
  onCancel,
  onConfirm
}) => {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isMatch = typed.trim() === trackerName.trim();

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatch || deleting) return;
    setDeleting(true);
    try {
      await onConfirm();
      onCancel();
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-modal-backdrop"
      onClick={onCancel}
    >
      <div
        className="surface-card rounded-2xl w-full max-w-md p-6 space-y-4 animate-modal-in border-rose-500/35"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-rose-500">
            <span className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <h2 className="font-display font-bold text-base">
              {t('common.permanentDeleteTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {t('common.permanentDeleteDesc', { name: trackerName })}
        </p>

        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold block"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('common.permanentDeletePrompt', { name: trackerName })}
            </label>
            <input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={trackerName}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm elevated-box focus:outline-none focus:ring-2 focus:ring-rose-500/50"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl text-xs font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!isMatch || deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('common.permanentDeleteButton')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
