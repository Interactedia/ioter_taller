"use client";
import { useRef, useState } from "react";
import { Download, Eye, FileText, Trash2, UploadCloud } from "lucide-react";
import { Button, Input, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Panel } from "@/components/ui/ds";
import { useDeleteDocument, useProjectDocuments, useUploadDocument, type DocumentItem } from "./hooks";

const ACCEPTED = ".pdf,.jpg,.jpeg,.png,.webp";
const MAX_BYTES = 25 * 1024 * 1024;

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "ORIGIN_NOT_ALLOWED") return "Origen no autorizado.";
    if (code === "DOCUMENT_TOO_LARGE") return "El archivo supera 25 MiB.";
    if (code === "DOCUMENT_TYPE_NOT_ALLOWED") return "Formato no admitido: solo PDF, JPEG, PNG o WebP.";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Error inesperado. Inténtelo de nuevo.";
}

function dateText(d: string): string {
  return d.slice(0, 10);
}

function kindText(doc: DocumentItem): string {
  const name = doc.originalName.toLowerCase();
  if (name.endsWith(".pdf")) return "PDF";
  if (name.endsWith(".png")) return "PNG";
  if (name.endsWith(".webp")) return "WebP";
  return "JPEG";
}

function isPreviewable(doc: DocumentItem): boolean {
  const name = doc.originalName.toLowerCase();
  return /\.(pdf|jpe?g|png|webp)$/.test(name);
}

function associationLabel(doc: DocumentItem): string {
  if (doc.paymentId) return "Cobro";
  if (doc.expenseId) return "Gasto";
  if (doc.stageId) return "Etapa";
  if (doc.itemId) return "Partida";
  return "Proyecto";
}

/** Pestaña Documentos del expediente (FE07). El backend valida tipo, tamaño y
 *  permisos; la UI no simula éxitos: un documento se marca eliminado solo si el
 *  backend lo confirma (status), nunca por optimismo local. */
export function DocumentsTab({
  projectId,
  canUpload,
  canDelete,
  projectStatusClosed,
}: {
  projectId: string;
  canUpload: boolean;
  canDelete: boolean;
  projectStatusClosed: boolean;
}) {
  const documents = useProjectDocuments(projectId, true);
  const upload = useUploadDocument(projectId);
  const remove = useDeleteDocument(projectId);
  const [classification, setClassification] = useState<"OPERATIONAL" | "FINANCIAL">("OPERATIONAL");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<{ id: string; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  if (documents.isPending) return <Spinner label="Cargando documentos…" />;
  if (documents.isError) return <Alert severity="error">{errorText(documents.error)}</Alert>;

  const list = documents.data?.items ?? [];
  // El backend marca la baja con deletedAt; PENDING_DELETE indica baja iniciada
  // con compensación de MinIO pendiente (no se declara eliminada).
  const live = list.filter((d) => d.deletedAt === null);

  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploadError(null);
    setUploaded(null);
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        setUploadError(`"${file.name}" supera 25 MiB.`);
        return;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("classification", classification);
      try {
        await upload.mutateAsync(form);
        setUploaded(`Documento "${file.name}" almacenado.`);
      } catch (e) {
        setUploadError(errorText(e));
        return;
      }
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  function startDelete(doc: DocumentItem) {
    setDeleteTarget(doc);
    setDeleteReason("");
    setDeleteError(null);
  }

  async function doDelete() {
    if (!deleteTarget || !deleteReason.trim()) {
      setDeleteError("El motivo es obligatorio.");
      return;
    }
    try {
      const result = (await remove.mutateAsync({ id: deleteTarget.id, reason: deleteReason.trim() })) as DocumentItem;
      if (result.status === "PENDING_DELETE") {
        setDeleteError("El backend reportó eliminación pendiente; el documento sigue visible.");
      } else {
        setDeleteTarget(null);
        setDeleteReason("");
      }
    } catch (e) {
      setDeleteError(errorText(e));
    }
  }

  return (
    <div className="space-y-4" data-testid="documents-tab">
      {canUpload && !projectStatusClosed && (
        <Panel
          title="Subir documento"
          description="PDF, JPEG, PNG o WebP; máximo 25 MiB. El backend valida y almacena en MinIO."
        >
          <div
            role="button"
            tabIndex={0}
            aria-label="Arrastrar o elegir archivos para subir"
            data-testid="documents-dropzone"
            onClick={() => fileInput.current?.click()}
            onKeyDown={(e) => e.key === "Enter" && fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void uploadFiles(e.dataTransfer.files);
            }}
            className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed px-4 py-5 text-center transition-colors ${
              dragging ? "border-accent bg-accent-soft" : "border-border hover:border-accent"
            }`}
          >
            <UploadCloud size={20} className="text-muted-foreground" aria-hidden />
            <p className="text-muted-foreground text-sm">Arrastre archivos aquí o haga clic para elegir</p>
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPTED}
              multiple
              className="hidden"
              onChange={(e) => void uploadFiles(e.target.files)}
              data-testid="documents-file-input"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="text-muted-foreground text-sm">Clasificación:</label>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value as "OPERATIONAL" | "FINANCIAL")}
              className="border-border bg-background rounded-md border px-2 py-1.5 text-sm"
              data-testid="documents-classification"
            >
              <option value="OPERATIONAL">Operativo</option>
              <option value="FINANCIAL">Financiero</option>
            </select>
            {upload.isPending && <Spinner label="Subiendo…" />}
          </div>
          {uploadError && <Alert severity="error">{uploadError}</Alert>}
          {uploaded && <SuccessNote data-testid="documents-uploaded-note">{uploaded}</SuccessNote>}
        </Panel>
      )}
      {projectStatusClosed && <Alert severity="info">El proyecto está cerrado; no admite nuevas cargas.</Alert>}

      {list.length === 0 ? (
        <EmptyState message="Sin documentos registrados." testId="documents-empty" />
      ) : (
        <Table head={["Nombre", "Tipo", "Asociación", "Fecha", ""]}>
          {live.map((doc) => (
            <tr key={doc.id} className="border-border border-t">
              <td className="px-3 py-2 text-sm font-medium">{doc.originalName}</td>
              <td className="px-3 py-2">
                <Badge tone={doc.classification === "FINANCIAL" ? "warning" : "neutral"}>
                  {doc.classification === "FINANCIAL" ? `${kindText(doc)} · Financiero` : `${kindText(doc)} · Operativo`}
                </Badge>
              </td>
              <td className="text-muted-foreground px-3 py-2 text-sm">{associationLabel(doc)}</td>
              <td className="tnum text-muted-foreground px-3 py-2 text-sm">{dateText(doc.createdAt)}</td>
              <td className="px-3 py-2 text-right">
                <div className="flex justify-end gap-1.5">
                  {isPreviewable(doc) && (
                    <Button
                      variant="outline"
                      aria-label={`Ver ${doc.originalName}`}
                      data-testid={`document-preview-${doc.id}`}
                      onClick={() => setPreview({ id: doc.id, name: doc.originalName })}
                    >
                      <Eye size={14} aria-hidden />
                    </Button>
                  )}
                  <a
                    href={`/api/documents/${doc.id}/download`}
                    download={doc.originalName}
                    aria-label={`Descargar ${doc.originalName}`}
                    data-testid={`document-download-${doc.id}`}
                    className="border-border bg-background hover:bg-accent-soft inline-flex min-h-9 items-center rounded-md border px-3 text-sm font-medium transition-colors"
                  >
                    <Download size={14} aria-hidden />
                  </a>
                  {canDelete && (
                    <Button variant="outline" aria-label={`Eliminar ${doc.originalName}`} onClick={() => startDelete(doc)}>
                      <Trash2 size={14} aria-hidden />
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-label={`Vista previa de ${preview.name}`}
          onClick={() => setPreview(null)}
          data-testid="documents-preview"
        >
          <div className="bg-background max-h-full w-full max-w-3xl overflow-auto rounded-lg p-3" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">{preview.name}</p>
              <Button variant="outline" onClick={() => setPreview(null)}>
                Cerrar
              </Button>
            </div>
            {preview.name.toLowerCase().endsWith(".pdf") ? (
              <iframe src={`/api/documents/${preview.id}/download`} title={preview.name} className="h-[70vh] w-full rounded" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/documents/${preview.id}/download`} alt={preview.name} className="max-h-[70vh] w-full object-contain" />
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-label="Eliminar documento"
          onClick={() => setDeleteTarget(null)}
        >
          <div className="bg-background w-full max-w-md rounded-lg p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center gap-2">
              <FileText size={16} aria-hidden />
              <p className="text-sm font-semibold">Eliminar "{deleteTarget.originalName}"</p>
            </div>
            <p className="text-muted-foreground mb-3 text-sm">
              La baja es trazable: se conservan asociaciones y auditoría (ADR-06).
            </p>
            <label className="mb-1 block text-sm font-medium">Motivo *</label>
            <Input
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Motivo obligatorio"
              maxLength={500}
              data-testid="documents-delete-reason"
            />
            {deleteError && <Alert severity="error">{deleteError}</Alert>}
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </Button>
              <Button onClick={() => void doDelete()} disabled={remove.isPending} data-testid="documents-delete-confirm">
                {remove.isPending ? "Eliminando…" : "Eliminar"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
