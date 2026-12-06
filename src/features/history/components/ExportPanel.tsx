import { useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
} from 'lucide-react';
import {
  exportDatabaseBackup,
  importDatabaseBackup,
  validateBackupPayload,
} from '@/db/backup';
import { db, type KineticLogDB } from '@/db/database';
import type { Exercise, SetLog, WorkoutSession } from '@/domain/types';
import {
  type ExportRange,
  generateCsvReport,
  generateMarkdownReport,
} from '@/services/export/exportData';
import {
  copyToClipboard,
  downloadTextFile,
} from '@/services/export/fileDownload';

interface ExportPanelProps {
  range: ExportRange;
  onRangeChange: (range: ExportRange) => void;
  filteredSessions: WorkoutSession[];
  allSetLogs: SetLog[];
  exercises: Exercise[];
  database?: KineticLogDB;
  onBackupRestored: () => Promise<void>;
}

const RANGE_OPTIONS: ReadonlyArray<{ id: ExportRange; label: string }> = [
  { id: 'week', label: 'Últimos 7 días' },
  { id: '4weeks', label: 'Últimas 4 semanas' },
  { id: 'all', label: 'Todo el historial' },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ExportPanel({
  range,
  onRangeChange,
  filteredSessions,
  allSetLogs,
  exercises,
  database = db,
  onBackupRestored,
}: ExportPanelProps) {
  const [copiedMarkdown, setCopiedMarkdown] = useState<boolean>(false);
  const [showBackupSection, setShowBackupSection] = useState<boolean>(false);
  const [pendingBackupPayload, setPendingBackupPayload] =
    useState<unknown>(null);
  const [pendingBackupSummary, setPendingBackupSummary] = useState<
    string | null
  >(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentRangeLabel =
    RANGE_OPTIONS.find((opt) => opt.id === range)?.label ?? 'Todo el historial';

  const buildMarkdown = (): string =>
    generateMarkdownReport({
      sessions: filteredSessions,
      setLogs: allSetLogs,
      exercises,
      rangeLabel: currentRangeLabel,
    });

  const handleDownloadMarkdown = () => {
    const md = buildMarkdown();
    downloadTextFile(
      md,
      `kinetic-log-${getTodayIso()}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdown();
    const ok = await copyToClipboard(md);
    if (ok) {
      setCopiedMarkdown(true);
      setTimeout(() => {
        setCopiedMarkdown(false);
      }, 2000);
    }
  };

  const handleDownloadCsv = () => {
    const sessionIds = new Set(filteredSessions.map((session) => session.id));
    const relevantLogs = allSetLogs.filter((log) =>
      sessionIds.has(log.sessionId),
    );
    const csv = generateCsvReport(filteredSessions, relevantLogs);
    downloadTextFile(
      csv,
      `kinetic-log-${getTodayIso()}.csv`,
      'text/csv;charset=utf-8',
    );
  };

  const handleExportJsonBackup = async () => {
    try {
      const backup = await exportDatabaseBackup(database);
      downloadTextFile(
        JSON.stringify(backup, null, 2),
        `kinetic-log-backup-${getTodayIso()}.json`,
        'application/json;charset=utf-8',
      );
      setBackupFeedback({
        type: 'success',
        message: 'Respaldo JSON exportado correctamente.',
      });
    } catch (error) {
      setBackupFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'No se pudo exportar el respaldo JSON.',
      });
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      const validated = validateBackupPayload(parsed);

      setPendingBackupPayload(validated);
      setPendingBackupSummary(
        `${validated.data.sessions.length} sesiones · ${validated.data.setLogs.length} series · ${validated.data.exercises.length} ejercicios`,
      );
      setBackupFeedback(null);
    } catch (error) {
      setPendingBackupPayload(null);
      setPendingBackupSummary(null);
      setBackupFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'El archivo seleccionado no es un respaldo JSON válido.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackupPayload) {
      return;
    }

    try {
      await importDatabaseBackup(pendingBackupPayload, database);
      setPendingBackupPayload(null);
      setPendingBackupSummary(null);
      await onBackupRestored();
      setBackupFeedback({
        type: 'success',
        message: 'Base de datos restaurada con éxito desde el respaldo.',
      });
    } catch (error) {
      setBackupFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Error al restaurar el respaldo.',
      });
    }
  };

  return (
    <section
      aria-labelledby="export-panel-heading"
      className="space-y-3 rounded-2xl border border-[#27272a] bg-[#18181b] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#10b981] uppercase">
            Exportador para IA y Datos
          </p>
          <h2
            id="export-panel-heading"
            className="text-base font-bold text-zinc-100"
          >
            Informes Gemini & CSV
          </h2>
        </div>

        <span className="rounded-full border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-xs font-semibold text-zinc-300">
          {filteredSessions.length}{' '}
          {filteredSessions.length === 1 ? 'sesión' : 'sesiones'}
        </span>
      </div>

      {/* Selector de rango */}
      <div className="grid grid-cols-3 gap-1.5">
        {RANGE_OPTIONS.map((option) => {
          const isSelected = range === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onRangeChange(option.id)}
              className={`min-h-[42px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors ${
                isSelected
                  ? 'border-[#10b981] bg-emerald-500/15 text-[#10b981]'
                  : 'border-[#27272a] bg-[#09090b] text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* Acciones principales de exportación */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleDownloadMarkdown}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#10b981] px-4 text-sm font-bold text-zinc-950 active:bg-emerald-400"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          Descargar Markdown para IA (.md)
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-bold text-zinc-200 active:bg-zinc-800"
          >
            {copiedMarkdown ? (
              <>
                <Check className="h-4 w-4 text-[#10b981]" aria-hidden="true" />
                <span className="text-[#10b981]">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#10b981]" aria-hidden="true" />
                <span>Copiar Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#09090b] px-3 text-xs font-bold text-zinc-200 active:bg-zinc-800"
          >
            <FileSpreadsheet
              className="h-4 w-4 text-[#10b981]"
              aria-hidden="true"
            />
            <span>Descargar CSV (.csv)</span>
          </button>
        </div>
      </div>

      {/* Sección colapsable de Respaldo Completo JSON */}
      <div className="rounded-xl border border-[#27272a] bg-[#09090b]/70">
        <button
          type="button"
          aria-expanded={showBackupSection}
          onClick={() => setShowBackupSection((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-[#10b981]" aria-hidden="true" />
            Respaldo completo (JSON)
          </span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              showBackupSection ? 'rotate-180 text-[#10b981]' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {showBackupSection && (
          <div className="space-y-2.5 border-t border-[#27272a] p-3.5">
            <p className="text-xs text-zinc-400">
              Guarda o restaura tus rutinas, presets caseros, sesiones y series
              de forma atómica.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportJsonBackup()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#18181b] px-3 text-xs font-semibold text-zinc-200"
              >
                <Download
                  className="h-3.5 w-3.5 text-[#10b981]"
                  aria-hidden="true"
                />
                Exportar backup JSON
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#27272a] bg-[#18181b] px-3 text-xs font-semibold text-zinc-200"
              >
                <Upload
                  className="h-3.5 w-3.5 text-[#10b981]"
                  aria-hidden="true"
                />
                Importar backup
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Seleccionar archivo JSON de respaldo"
                onChange={(event) => void handleFileChange(event)}
                className="hidden"
              />
            </div>

            {pendingBackupSummary && (
              <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <p className="font-semibold text-amber-200">
                  ¿Reemplazar los datos actuales con este respaldo?
                </p>
                <p className="text-zinc-300">{pendingBackupSummary}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingBackupPayload(null);
                      setPendingBackupSummary(null);
                    }}
                    className="min-h-[40px] flex-1 rounded-lg border border-[#27272a] bg-[#09090b] font-semibold text-zinc-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmRestore()}
                    className="min-h-[40px] flex-1 rounded-lg bg-[#10b981] font-bold text-zinc-950"
                  >
                    Confirmar restauración
                  </button>
                </div>
              </div>
            )}

            {backupFeedback && (
              <p
                role="status"
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  backupFeedback.type === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-[#10b981]'
                    : 'border-red-500/30 bg-red-500/10 text-red-300'
                }`}
              >
                {backupFeedback.message}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
