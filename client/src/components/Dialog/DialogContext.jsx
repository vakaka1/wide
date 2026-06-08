import { createContext, useContext, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const DialogContext = createContext(null);

export function DialogProvider({ children }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState(null); // { type, title, message, onConfirm, onCancel, confirmText, cancelText, placeholder, defaultValue }

  const confirm = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      setDialog({
        type: 'confirm',
        title: options.title || t('common.confirm'),
        message,
        confirmText: options.confirmText || t('common.confirm'),
        cancelText: options.cancelText || t('common.cancel'),
        onConfirm: () => {
          setDialog(null);
          resolve(true);
        },
        onCancel: () => {
          setDialog(null);
          resolve(false);
        }
      });
    });
  }, [t]);

  const prompt = useCallback((message, defaultValue = '', options = {}) => {
    return new Promise((resolve) => {
      setDialog({
        type: 'prompt',
        title: options.title || message,
        message: options.message || '',
        placeholder: options.placeholder || '',
        defaultValue,
        confirmText: options.confirmText || t('common.save'),
        cancelText: options.cancelText || t('common.cancel'),
        onConfirm: (value) => {
          setDialog(null);
          resolve(value);
        },
        onCancel: () => {
          setDialog(null);
          resolve(null);
        }
      });
    });
  }, [t]);

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      {dialog && <DialogComponent dialog={dialog} />}
    </DialogContext.Provider>
  );
}

function DialogComponent({ dialog }) {
  const [value, setValue] = useState(dialog.defaultValue || '');

  return (
    <div className="ide-dialog-overlay" onClick={dialog.onCancel}>
      <div className="ide-dialog" onClick={e => e.stopPropagation()}>
        <div className="ide-dialog-header">
          {dialog.title}
        </div>
        <div className="ide-dialog-body">
          {dialog.message && <p>{dialog.message}</p>}
          {dialog.type === 'prompt' && (
            <input
              autoFocus
              className="ide-dialog-input"
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder={dialog.placeholder}
              onKeyDown={e => {
                if (e.key === 'Enter') dialog.onConfirm(value);
                if (e.key === 'Escape') dialog.onCancel();
              }}
            />
          )}
        </div>
        <div className="ide-dialog-footer">
          <button className="ide-dialog-btn cancel" onClick={dialog.onCancel}>
            {dialog.cancelText}
          </button>
          <button className="ide-dialog-btn confirm" onClick={() => dialog.onConfirm(value)}>
            {dialog.confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be used within DialogProvider');
  return ctx;
}
