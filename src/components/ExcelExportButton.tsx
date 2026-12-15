import { useState } from 'react';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function ExcelExportButton({ month, label }: { month: string; label: string }) {
  const { data, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function exportWorkbook() {
    if (!window.confirm('Az Excel-fájl azonosítható egészségügyi adatokat tartalmazhat. A hónapszűrő csak az időpontokra vonatkozik. Letöltöd a fájlt?')) return;
    setError('');
    setBusy(true);
    try {
      const { downloadPracticeWorkbook } = await import('../lib/excelExport');
      downloadPracticeWorkbook(data, month);
      notify('Az Excel-munkafüzet letöltése elindult.');
    } catch (failure) {
      setError(failure instanceof Error && failure.name === 'WorkbookExportError'
        ? failure.message : 'Nem sikerült elkészíteni az Excel-munkafüzetet. Próbáld újra.');
    } finally { setBusy(false); }
  }
  return <div>
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void exportWorkbook()}>
      <Download size={16} /> {busy ? 'Munkafüzet készítése…' : label}
    </button>
    {error && <p className="alert alert-red mt-2" role="alert">{error}</p>}
  </div>;
}
