import {t,errorText} from './i18n.js';

// Hints belong to Studio; retain the exact Engine message, referring file and JSON pointer.
export function diagnosticMessage(d) {
  if (d.messageKey) return errorText(d);
  const hint=t(`diagnostics.${d.code}`,{},'');
  return hint ? `${hint}\n${t('diagnostics.detail',{text:d.message})}` : d.message;
}

export function diagnosticText(d) {
  return `${d.code}${d.file ? ` · ${d.file}` : ''}${d.pointer ? `#${d.pointer}` : ''}: ${diagnosticMessage(d)}`;
}
