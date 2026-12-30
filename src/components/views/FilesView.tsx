import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  File,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  History,
  Link2,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { formatDate, pickText } from '../../lib/format';
import { t, translateError } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  FileFolder,
  Invoice,
  LinkedEntityType,
  Party,
  Project,
  SalesOrder,
  WorkspaceFile,
} from '../../types/os';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { PaginationBar } from '../ui/PaginationBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';

const MAX_CLIENT_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: globalThis.File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read local file.'));
    reader.readAsDataURL(file);
  });
}

function getFileIcon(mimeType: string) {
  const m = mimeType.toLowerCase();
  if (m.startsWith('image/')) return FileImage;
  if (m === 'application/pdf' || m.startsWith('text/plain') || m.includes('word')) {
    return FileText;
  }
  if (m.includes('csv') || m.includes('sheet') || m.includes('excel')) {
    return FileSpreadsheet;
  }
  if (m.includes('json') || m.includes('markdown')) return FileCode2;
  return File;
}

interface FilesViewProps {
  uploadModalOpen: boolean;
  onCloseUploadModal: () => void;
  onOpenUploadModal: () => void;
}

export function FilesView({
  uploadModalOpen,
  onCloseUploadModal,
  onOpenUploadModal,
}: FilesViewProps) {
  const {
    state,
    hasPermission,
    fetchFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    uploadFile,
    uploadFileVersion,
    updateFileMeta,
    deleteFile,
    fetchFileBlob,
  } = useWorkspace();
  const { locale, calendar } = state.config;
  const canWrite = hasPermission('files:write');

  // Folder state
  const [folders, setFolders] = useState<FileFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all'); // 'all' | 'root' | folderId
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);

  // Table pagination & filters
  const [searchQ, setSearchQ] = useState('');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Upload modal state
  const [pickedFile, setPickedFile] = useState<globalThis.File | null>(null);
  const [uploadFolderId, setUploadFolderId] = useState<string>('');
  const [uploadEntityType, setUploadEntityType] = useState<LinkedEntityType | ''>('');
  const [uploadEntityId, setUploadEntityId] = useState<string>('');
  const [uploadEntityLabel, setUploadEntityLabel] = useState<string>('');
  const [uploadNote, setUploadNote] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Detail / Preview / Versions / Meta modal state
  const [activeFile, setActiveFile] = useState<WorkspaceFile | null>(null);
  const [detailTab, setDetailTab] = useState<'preview' | 'versions' | 'meta'>('preview');
  const [previewVersion, setPreviewVersion] = useState<number | undefined>(undefined);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewError, setPreviewError] = useState<string | null>(null);

  // New version form inside Detail modal
  const [versionFile, setVersionFile] = useState<globalThis.File | null>(null);
  const [versionNote, setVersionNote] = useState('');
  const [versionBusy, setVersionBusy] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);

  // Meta edit form inside Detail modal
  const [editName, setEditName] = useState('');
  const [editFolderId, setEditFolderId] = useState('');
  const [editEntityType, setEditEntityType] = useState<LinkedEntityType | ''>('');
  const [editEntityId, setEditEntityId] = useState('');
  const [editEntityLabel, setEditEntityLabel] = useState('');
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  const loadFolders = useCallback(async () => {
    try {
      const list = await fetchFolders();
      setFolders(list);
    } catch {
      // handled silently
    }
  }, [fetchFolders]);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders, state.config.id]);

  const filesQuery = usePaginatedQuery<WorkspaceFile>({
    resource: 'files',
    page,
    pageSize,
    q: searchQ,
    filters: {
      folderId: selectedFolderId,
      linkedEntityType: entityFilter,
    },
  });

  useEffect(() => {
    setPage(1);
  }, [selectedFolderId, entityFilter, searchQ, pageSize]);

  // Sync default destination folder when opening upload modal
  useEffect(() => {
    if (uploadModalOpen) {
      setPickedFile(null);
      setUploadFolderId(
        selectedFolderId !== 'all' && selectedFolderId !== 'root'
          ? selectedFolderId
          : '',
      );
      setUploadEntityType('');
      setUploadEntityId('');
      setUploadEntityLabel('');
      setUploadNote('');
      setUploadError(null);
    }
  }, [uploadModalOpen, selectedFolderId]);

  // Populate meta form when activeFile changes
  useEffect(() => {
    if (!activeFile) return;
    setEditName(activeFile.name);
    setEditFolderId(activeFile.folderId ?? '');
    setEditEntityType(activeFile.linkedEntityType ?? '');
    setEditEntityId(activeFile.linkedEntityId ?? '');
    setEditEntityLabel(
      activeFile.linkedEntityLabel
        ? pickText(activeFile.linkedEntityLabel, locale)
        : '',
    );
    setVersionFile(null);
    setVersionNote('');
    setVersionError(null);
    setMetaError(null);
  }, [activeFile, locale]);

  // Load secure preview blob with Bearer auth when Detail modal is on Preview tab
  useEffect(() => {
    if (!activeFile || detailTab !== 'preview') {
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;

    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewUrl(null);
    setPreviewText(null);

    const verNum = previewVersion ?? activeFile.currentVersion;
    fetchFileBlob(activeFile.id, { version: verNum, inline: true })
      .then(async ({ blob, contentType }) => {
        if (cancelled) return;
        const mime = contentType.split(';')[0].trim().toLowerCase();
        setPreviewMime(mime);
        if (
          mime.startsWith('text/') ||
          mime === 'application/json'
        ) {
          const text = await blob.text();
          if (!cancelled) setPreviewText(text.slice(0, 120_000));
        } else if (mime.startsWith('image/') || mime === 'application/pdf') {
          createdUrl = URL.createObjectURL(blob);
          setPreviewUrl(createdUrl);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error ? err.message : 'Failed to read file.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeFile, detailTab, previewVersion, fetchFileBlob]);

  const folderMap = useMemo(() => {
    const map = new Map<string, FileFolder>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setFolderBusy(true);
    try {
      const next = await createFolder({
        name: newFolderName.trim(),
        parentId:
          selectedFolderId !== 'all' && selectedFolderId !== 'root'
            ? selectedFolderId
            : null,
      });
      setFolders(next);
      setNewFolderName('');
      setNewFolderOpen(false);
    } finally {
      setFolderBusy(false);
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!renameFolderValue.trim()) {
      setRenamingFolderId(null);
      return;
    }
    setFolderBusy(true);
    try {
      const next = await renameFolder(folderId, renameFolderValue.trim());
      setFolders(next);
      setRenamingFolderId(null);
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    setFolderBusy(true);
    try {
      const next = await deleteFolder(folderId);
      setFolders(next);
      if (selectedFolderId === folderId) setSelectedFolderId('all');
      filesQuery.refetch();
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDownload = async (file: WorkspaceFile, version?: number) => {
    try {
      const { blob } = await fetchFileBlob(file.id, { version, inline: false });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = version && version !== file.currentVersion
        ? `v${version}-${file.name}`
        : file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // handled by caller
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickedFile) return;
    if (pickedFile.size > MAX_CLIENT_BYTES) {
      setUploadError('File exceeds the 10 MB maximum upload size.');
      return;
    }
    setUploadBusy(true);
    setUploadError(null);
    try {
      const base64Content = await readFileAsBase64(pickedFile);
      await uploadFile({
        name: pickedFile.name,
        mimeType: pickedFile.type || 'application/octet-stream',
        base64Content,
        folderId: uploadFolderId || null,
        linkedEntityType: uploadEntityType && uploadEntityId ? uploadEntityType : null,
        linkedEntityId: uploadEntityType && uploadEntityId ? uploadEntityId : null,
        changeNote: uploadNote.trim() || undefined,
      });
      await loadFolders();
      filesQuery.refetch();
      onCloseUploadModal();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload file.');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleUploadVersionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile || !versionFile) return;
    if (versionFile.size > MAX_CLIENT_BYTES) {
      setVersionError('File exceeds the 10 MB maximum upload size.');
      return;
    }
    setVersionBusy(true);
    setVersionError(null);
    try {
      const base64Content = await readFileAsBase64(versionFile);
      const updated = await uploadFileVersion(activeFile.id, {
        name: versionFile.name,
        mimeType: versionFile.type || 'application/octet-stream',
        base64Content,
        changeNote: versionNote.trim() || undefined,
      });
      setActiveFile({
        ...updated,
        linkedEntityLabel: activeFile.linkedEntityLabel,
      });
      setPreviewVersion(updated.currentVersion);
      setVersionFile(null);
      setVersionNote('');
      filesQuery.refetch();
    } catch (err) {
      setVersionError(
        err instanceof Error ? err.message : 'Failed to upload new version.',
      );
    } finally {
      setVersionBusy(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile) return;
    setMetaBusy(true);
    setMetaError(null);
    try {
      const updated = await updateFileMeta(activeFile.id, {
        name: editName.trim() || activeFile.name,
        folderId: editFolderId || null,
        linkedEntityType: editEntityType && editEntityId ? editEntityType : null,
        linkedEntityId: editEntityType && editEntityId ? editEntityId : null,
      });
      setActiveFile(updated);
      await loadFolders();
      filesQuery.refetch();
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : 'Failed to update file.');
    } finally {
      setMetaBusy(false);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    await deleteFile(fileId);
    if (activeFile?.id === fileId) setActiveFile(null);
    await loadFolders();
    filesQuery.refetch();
  };

  const renderEntityTypeLabel = (type?: LinkedEntityType) => {
    if (type === 'party') return t(locale, 'filesLinkParty');
    if (type === 'project') return t(locale, 'filesLinkProject');
    if (type === 'order') return t(locale, 'filesLinkOrder');
    if (type === 'invoice') return t(locale, 'filesLinkInvoice');
    return '—';
  };

  const renderEntityPicker = (
    entityType: LinkedEntityType | '',
    entityId: string,
    entityLabel: string,
    onSelect: (id: string, label: string) => void,
  ) => {
    if (!entityType) return null;

    if (entityType === 'party') {
      return (
        <SearchableSelect<Party>
          resource="parties"
          value={entityId}
          selectedLabel={entityLabel}
          clearable
          onChange={(id, item) =>
            onSelect(id, item ? pickText(item.name, locale) : '')
          }
          getOptionId={(p) => p.id}
          getOptionLabel={(p) => pickText(p.name, locale)}
          getOptionSublabel={(p) => p.code}
          placeholder={t(locale, 'filesLinkRecordLabel')}
        />
      );
    }
    if (entityType === 'project') {
      return (
        <SearchableSelect<Project>
          resource="projects"
          value={entityId}
          selectedLabel={entityLabel}
          clearable
          onChange={(id, item) =>
            onSelect(
              id,
              item ? `${item.code} · ${pickText(item.title, locale)}` : '',
            )
          }
          getOptionId={(p) => p.id}
          getOptionLabel={(p) => `${p.code} · ${pickText(p.title, locale)}`}
          placeholder={t(locale, 'filesLinkRecordLabel')}
        />
      );
    }
    if (entityType === 'order') {
      return (
        <SearchableSelect<SalesOrder>
          resource="orders"
          value={entityId}
          selectedLabel={entityLabel}
          clearable
          onChange={(id, item) => onSelect(id, item ? item.number : '')}
          getOptionId={(o) => o.id}
          getOptionLabel={(o) => o.number}
          getOptionSublabel={(o) => o.status}
          placeholder={t(locale, 'filesLinkRecordLabel')}
        />
      );
    }
    return (
      <SearchableSelect<Invoice>
        resource="invoices"
        value={entityId}
        selectedLabel={entityLabel}
        clearable
        onChange={(id, item) => onSelect(id, item ? item.number : '')}
        getOptionId={(inv) => inv.id}
        getOptionLabel={(inv) => inv.number}
        getOptionSublabel={(inv) => inv.status}
        placeholder={t(locale, 'filesLinkRecordLabel')}
      />
    );
  };

  const openDetails = (file: WorkspaceFile, initialTab: 'preview' | 'versions' | 'meta' = 'preview') => {
    setActiveFile(file);
    setDetailTab(initialTab);
    setPreviewVersion(file.currentVersion);
  };

  const activeFolderLabel =
    selectedFolderId === 'all'
      ? t(locale, 'filesAllFiles')
      : selectedFolderId === 'root'
        ? t(locale, 'filesRootFolder')
        : folderMap.get(selectedFolderId)?.name ?? t(locale, 'filesAllFiles');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {t(locale, 'filesTitle')}
          </h1>
          <p className="text-[14px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {t(locale, 'filesSubtitle')}
          </p>
        </div>

        {canWrite && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNewFolderOpen((v) => !v)}
              className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              <FolderPlus className="h-4 w-4" />
              <span>{t(locale, 'filesNewFolder')}</span>
            </button>
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] transition-colors whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>{t(locale, 'filesUploadBtn')}</span>
            </button>
          </div>
        )}
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Folder Tree */}
        <aside className="bg-white border border-[#d2d2d7]/70 rounded-[18px] p-3 space-y-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          <div className="px-2.5 py-1 text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'filesFoldersHeading')}
          </div>

          <button
            type="button"
            onClick={() => setSelectedFolderId('all')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] text-[13px] transition-colors ${
              selectedFolderId === 'all'
                ? 'bg-[#1d1d1f] text-white font-medium dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                : 'text-[#424245] hover:bg-[#f5f5f7] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <FolderOpen className="h-4 w-4 shrink-0" />
              <span className="truncate">{t(locale, 'filesAllFiles')}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedFolderId('root')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] text-[13px] transition-colors ${
              selectedFolderId === 'root'
                ? 'bg-[#1d1d1f] text-white font-medium dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                : 'text-[#424245] hover:bg-[#f5f5f7] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Folder className="h-4 w-4 shrink-0" />
              <span className="truncate">{t(locale, 'filesRootFolder')}</span>
            </span>
          </button>

          {folders.length > 0 && (
            <div className="pt-2 mt-2 border-t border-[#f5f5f7] space-y-1 dark:border-[#2c2c2e]">
              {folders.map((folder) => {
                const isSelected = selectedFolderId === folder.id;
                const isRenaming = renamingFolderId === folder.id;
                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center gap-1 rounded-[10px] transition-colors ${
                      isSelected
                        ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'text-[#424245] hover:bg-[#f5f5f7] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleRenameFolder(folder.id);
                        }}
                        className="flex-1 flex items-center gap-1 p-1"
                      >
                        <input
                          autoFocus
                          value={renameFolderValue}
                          onChange={(e) => setRenameFolderValue(e.target.value)}
                          onBlur={() => void handleRenameFolder(folder.id)}
                          className="w-full h-7 px-2.5 text-[12.5px] text-[#1d1d1f] bg-white border border-[#0071e3] rounded-full focus:outline-none dark:text-[#f5f5f7] dark:bg-[#1c1c1e]"
                        />
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(folder.id)}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-[13px] text-start"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Folder className="h-4 w-4 shrink-0 opacity-80" />
                            <span className="truncate">{folder.name}</span>
                          </span>
                          <span
                            className={`text-[11px] tabular-nums shrink-0 ${
                              isSelected ? 'text-white/75' : 'text-[#86868b] dark:text-[#8e8e93]'
                            }`}
                          >
                            {folder.fileCount ?? 0}
                          </span>
                        </button>
                        {canWrite && (
                          <div className="hidden group-hover:flex items-center pe-1.5 gap-0.5 shrink-0">
                            <button
                              type="button"
                              title={t(locale, 'filesRenameFolder')}
                              onClick={() => {
                                setRenamingFolderId(folder.id);
                                setRenameFolderValue(folder.name);
                              }}
                              className={`p-1 rounded-full ${
                                isSelected
                                  ? 'hover:bg-white/15 text-white'
                                  : 'hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] text-[#6e6e73] dark:text-[#a1a1a6]'
                              }`}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title={t(locale, 'filesDeleteFolder')}
                              disabled={folderBusy}
                              onClick={() => void handleDeleteFolder(folder.id)}
                              className={`p-1 rounded-full ${
                                isSelected
                                  ? 'hover:bg-white/15 text-white'
                                  : 'hover:bg-rose-50 text-rose-600 dark:hover:bg-rose-500/15 dark:text-rose-400'
                              }`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {newFolderOpen && canWrite && (
            <form
              onSubmit={handleCreateFolder}
              className="pt-2 mt-2 border-t border-[#f5f5f7] space-y-2 dark:border-[#2c2c2e]"
            >
              <input
                autoFocus
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={t(locale, 'filesFolderNamePh')}
                className="w-full h-9 px-3.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(false)}
                  className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] rounded-full dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={folderBusy}
                  className="px-3.5 py-1 text-[12px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                >
                  {t(locale, 'create')}
                </button>
              </div>
            </form>
          )}
        </aside>

        {/* Main Files Table Panel */}
        <section className="bg-white border border-[#d2d2d7]/70 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          {/* Filter Bar */}
          <div className="p-4 border-b border-[#e5e5ea] space-y-3 dark:border-[#2c2c2e]">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              <FolderOpen className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{activeFolderLabel}</span>
              <span className="text-[12px] font-normal text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                ({filesQuery.total})
              </span>
            </div>

            <CollapsibleFilterBar
              locale={locale}
              searchValue={searchQ}
              onSearchChange={setSearchQ}
              searchPlaceholder={t(locale, 'filesSearchPh')}
              activeFilterCount={entityFilter !== 'all' ? 1 : 0}
              onResetFilters={() => setEntityFilter('all')}
            >
              <select
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                className="h-9 px-3.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="all">{t(locale, 'filesFilterAllEntities')}</option>
                <option value="party">{t(locale, 'filesLinkParty')}</option>
                <option value="project">{t(locale, 'filesLinkProject')}</option>
                <option value="order">{t(locale, 'filesLinkOrder')}</option>
                <option value="invoice">{t(locale, 'filesLinkInvoice')}</option>
                <option value="unlinked">{t(locale, 'filesFilterUnlinked')}</option>
              </select>
            </CollapsibleFilterBar>
          </div>

          {/* Table / Mobile Cards / Empty / Loading */}
          {filesQuery.loading && filesQuery.items.length === 0 ? (
            <div className="py-16 flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6]">
              <Loader2 className="h-5 w-5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
            </div>
          ) : (
            <ResponsiveDataView
              items={filesQuery.items}
              keyExtractor={(file) => file.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="py-16 px-6 text-center space-y-3">
                  <div className="mx-auto h-12 w-12 rounded-full bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                    <FolderOpen className="h-5 w-5" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'filesEmptyTitle')}
                    </h3>
                    <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'filesEmptyDesc')}
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={onOpenUploadModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                    >
                      <Upload className="h-4 w-4" />
                      <span>{t(locale, 'filesUploadBtn')}</span>
                    </button>
                  )}
                </div>
              }
              renderMobileCard={(file) => {
                const Icon = getFileIcon(file.mimeType);
                const folderName = file.folderId
                  ? folderMap.get(file.folderId)?.name
                  : undefined;
                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => openDetails(file, 'preview')}
                        className="flex items-start gap-2.5 text-start min-w-0 flex-1 group"
                      >
                        <div className="h-9 w-9 rounded-[10px] bg-[#f5f5f7] text-[#424245] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-[#1d1d1f] group-hover:text-[#0066cc] truncate dark:text-[#f5f5f7]">
                            {file.name}
                          </div>
                          <div className="text-[11.5px] text-[#86868b] truncate mt-0.5 dark:text-[#8e8e93]">
                            {file.uploadedByName}
                            {folderName ? ` · ${folderName}` : ''}
                          </div>
                        </div>
                      </button>
                      <span className="font-mono text-[11.5px] font-medium text-[#424245] shrink-0 tabular-nums dark:text-[#d1d1d6]">
                        v{file.currentVersion}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span>{formatBytes(file.sizeBytes)}</span>
                        <span>·</span>
                        <span>{formatDate(file.updatedAt, calendar, locale)}</span>
                      </div>
                      {file.linkedEntityType && (
                        <div className="flex items-center gap-1 text-[#424245] truncate max-w-[170px] dark:text-[#d1d1d6]">
                          <Link2 className="h-3 w-3 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                          <span className="truncate">
                            {file.linkedEntityLabel
                              ? pickText(file.linkedEntityLabel, locale)
                              : renderEntityTypeLabel(file.linkedEntityType)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <button
                        type="button"
                        title={t(locale, 'filesPreviewBtn')}
                        onClick={() => openDetails(file, 'preview')}
                        className="p-2 rounded-full text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:hover:text-[#f5f5f7]"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title={t(locale, 'filesVersionsTab')}
                        onClick={() => openDetails(file, 'versions')}
                        className="p-2 rounded-full text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:hover:text-[#f5f5f7]"
                      >
                        <History className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title={t(locale, 'filesDownloadBtn')}
                        onClick={() => void handleDownload(file)}
                        className="p-2 rounded-full text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:hover:text-[#f5f5f7]"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          title={t(locale, 'filesDeleteFileBtn')}
                          onClick={() => void handleDeleteFile(file.id)}
                          className="p-2 rounded-full text-[#86868b] hover:bg-rose-50 hover:text-rose-600 dark:text-[#8e8e93] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse">
                    <thead>
                      <tr className="border-b border-[#e5e5ea] bg-[#fbfbfd] text-[11.5px] font-medium text-[#6e6e73] dark:border-[#2c2c2e] dark:bg-[#161618] dark:text-[#a1a1a6]">
                        <th className="py-2.5 px-4 text-start">{t(locale, 'filesColName')}</th>
                        <th className="py-2.5 px-3 text-start">{t(locale, 'filesColVersion')}</th>
                        <th className="py-2.5 px-3 text-end">{t(locale, 'filesColSize')}</th>
                        <th className="py-2.5 px-3 text-start">{t(locale, 'filesColLinked')}</th>
                        <th className="py-2.5 px-3 text-start">{t(locale, 'filesColUpdated')}</th>
                        <th className="py-2.5 px-4 text-end">{t(locale, 'filesColActions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] text-[13px] dark:divide-[#2c2c2e]">
                      {filesQuery.items.map((file) => {
                        const Icon = getFileIcon(file.mimeType);
                        const folderName = file.folderId
                          ? folderMap.get(file.folderId)?.name
                          : undefined;
                        return (
                          <tr
                            key={file.id}
                            className="hover:bg-[#f5f5f7]/50 transition-colors dark:hover:bg-[#2c2c2e]/50"
                          >
                            <td className="py-3 px-4 max-w-[280px]">
                              <button
                                type="button"
                                onClick={() => openDetails(file, 'preview')}
                                className="flex items-center gap-2.5 text-start min-w-0 group"
                              >
                                <div className="h-8 w-8 rounded-[10px] bg-[#f5f5f7] text-[#424245] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-medium text-[#1d1d1f] group-hover:text-[#0066cc] truncate dark:text-[#f5f5f7]">
                                    {file.name}
                                  </div>
                                  <div className="text-[11.5px] text-[#86868b] truncate dark:text-[#8e8e93]">
                                    {file.uploadedByName}
                                    {folderName ? ` · ${folderName}` : ''}
                                  </div>
                                </div>
                              </button>
                            </td>
                            <td className="py-3 px-3 tabular-nums font-mono text-[12px] text-[#424245] dark:text-[#d1d1d6]">
                              v{file.currentVersion}
                            </td>
                            <td className="py-3 px-3 text-end tabular-nums text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {formatBytes(file.sizeBytes)}
                            </td>
                            <td className="py-3 px-3">
                              {file.linkedEntityType ? (
                                <div className="flex items-center gap-1.5 text-[12px] text-[#424245] dark:text-[#d1d1d6]">
                                  <Link2 className="h-3.5 w-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                                  <span className="truncate max-w-[180px]">
                                    {file.linkedEntityLabel
                                      ? pickText(file.linkedEntityLabel, locale)
                                      : renderEntityTypeLabel(file.linkedEntityType)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 tabular-nums text-[12px] text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]">
                              {formatDate(file.updatedAt, calendar, locale)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  title={t(locale, 'filesPreviewBtn')}
                                  onClick={() => openDetails(file, 'preview')}
                                  className="p-1.5 rounded-full text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  title={t(locale, 'filesVersionsTab')}
                                  onClick={() => openDetails(file, 'versions')}
                                  className="p-1.5 rounded-full text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                                >
                                  <History className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  title={t(locale, 'filesDownloadBtn')}
                                  onClick={() => void handleDownload(file)}
                                  className="p-1.5 rounded-full text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                                >
                                  <Download className="h-4 w-4" />
                                </button>
                                {canWrite && (
                                  <button
                                    type="button"
                                    title={t(locale, 'filesDeleteFileBtn')}
                                    onClick={() => void handleDeleteFile(file.id)}
                                    className="p-1.5 rounded-full text-[#86868b] hover:bg-rose-50 hover:text-rose-600 dark:text-[#8e8e93] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
          )}

          {/* Server-Side Pagination Bar */}
          {filesQuery.total > 0 && (
            <div className="px-4 py-3 border-t border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]">
              <PaginationBar
                page={filesQuery.page}
                pageSize={filesQuery.pageSize}
                total={filesQuery.total}
                totalPages={filesQuery.totalPages}
                loading={filesQuery.loading}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          )}
        </section>
      </div>

      {/* Upload File Modal */}
      {uploadModalOpen && canWrite && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={onCloseUploadModal}
        >
          <div
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[22px] p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'filesUploadTitle')}
              </h3>
              <button
                type="button"
                onClick={onCloseUploadModal}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              {/* Drop Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) setPickedFile(f);
                }}
                className="border border-dashed border-[#d2d2d7] hover:border-[#0071e3] rounded-[18px] p-6 text-center cursor-pointer bg-[#f5f5f7]/50 transition-colors space-y-1.5 dark:border-[#38383a] dark:bg-[#2c2c2e]/50"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setPickedFile(f);
                  }}
                />
                <Upload className="h-6 w-6 mx-auto text-[#0071e3] dark:text-[#2997ff]" />
                <div className="text-[13.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {pickedFile ? pickedFile.name : t(locale, 'filesDropPrompt')}
                </div>
                <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {pickedFile
                    ? `${formatBytes(pickedFile.size)} · ${pickedFile.type || 'file'}`
                    : t(locale, 'filesSizeLimitHint')}
                </div>
              </div>

              {/* Destination Folder */}
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'filesTargetFolder')}
                </label>
                <select
                  value={uploadFolderId}
                  onChange={(e) => setUploadFolderId(e.target.value)}
                  className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  <option value="">{t(locale, 'filesRootFolder')}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Optional Link to Record */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'filesLinkTypeLabel')}
                  </label>
                  <select
                    value={uploadEntityType}
                    onChange={(e) => {
                      setUploadEntityType(e.target.value as LinkedEntityType | '');
                      setUploadEntityId('');
                      setUploadEntityLabel('');
                    }}
                    className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="">{t(locale, 'filesLinkNone')}</option>
                    <option value="party">{t(locale, 'filesLinkParty')}</option>
                    <option value="project">{t(locale, 'filesLinkProject')}</option>
                    <option value="order">{t(locale, 'filesLinkOrder')}</option>
                    <option value="invoice">{t(locale, 'filesLinkInvoice')}</option>
                  </select>
                </div>

                {uploadEntityType && (
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'filesLinkRecordLabel')}
                    </label>
                    {renderEntityPicker(
                      uploadEntityType,
                      uploadEntityId,
                      uploadEntityLabel,
                      (id, lbl) => {
                        setUploadEntityId(id);
                        setUploadEntityLabel(lbl);
                      },
                    )}
                  </div>
                )}
              </div>

              {/* Change note */}
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'filesChangeNoteLabel')}
                </label>
                <input
                  value={uploadNote}
                  onChange={(e) => setUploadNote(e.target.value)}
                  placeholder={t(locale, 'filesChangeNotePh')}
                  className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              {uploadError && (
                <div className="text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] px-3.5 py-2 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                  {translateError(locale, uploadError)}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseUploadModal}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!pickedFile || uploadBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                >
                  {uploadBusy
                    ? t(locale, 'filesUploadingEllipsis')
                    : t(locale, 'filesUploadBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* File Details / Preview / Versions / Link Modal */}
      {activeFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setActiveFile(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-white border border-[#d2d2d7] rounded-[22px] shadow-[0_24px_60px_rgba(0,0,0,0.22)] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#e5e5ea] flex items-center justify-between gap-4 dark:border-[#2c2c2e]">
              <div className="min-w-0">
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                  {activeFile.name}
                </h3>
                <div className="text-[12px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                  v{previewVersion ?? activeFile.currentVersion} ·{' '}
                  {formatBytes(activeFile.sizeBytes)} ·{' '}
                  {activeFile.storageDriver === 's3'
                    ? t(locale, 'filesStorageS3')
                    : t(locale, 'filesStorageLocal')}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownload(activeFile, previewVersion)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t(locale, 'filesDownloadBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFile(null)}
                  aria-label={t(locale, 'close')}
                  className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-6 py-2.5 border-b border-[#f5f5f7] bg-[#fbfbfd] flex items-center gap-2 dark:border-[#2c2c2e] dark:bg-[#161618]">
              {(
                [
                  ['preview', t(locale, 'filesPreviewTab')],
                  ['versions', `${t(locale, 'filesVersionsTab')} (${activeFile.versions.length})`],
                  ['meta', t(locale, 'filesMetaTab')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDetailTab(key)}
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-colors ${
                    detailTab === key
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                      : 'text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-6">
              {detailTab === 'preview' && (
                <div className="space-y-4">
                  {previewLoading ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#6e6e73] text-[13px] dark:text-[#a1a1a6]">
                      <Loader2 className="h-5 w-5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'filesPreviewLoading')}</span>
                    </div>
                  ) : previewError ? (
                    <div className="py-12 text-center text-[13px] text-rose-700 dark:text-rose-400">
                      {translateError(locale, previewError)}
                    </div>
                  ) : previewUrl && previewMime.startsWith('image/') ? (
                    <div className="bg-[#f5f5f7] rounded-[16px] p-4 flex items-center justify-center dark:bg-[#2c2c2e]">
                      <img
                        src={previewUrl}
                        alt={activeFile.name}
                        className="max-h-[54vh] max-w-full rounded-[10px] object-contain"
                      />
                    </div>
                  ) : previewUrl && previewMime === 'application/pdf' ? (
                    <iframe
                      src={previewUrl}
                      title={activeFile.name}
                      className="w-full h-[56vh] rounded-[14px] border border-[#d2d2d7] dark:border-[#38383a]"
                    />
                  ) : previewText !== null ? (
                    <pre className="w-full max-h-[54vh] overflow-auto bg-[#f5f5f7] text-[#1d1d1f] text-[12.5px] font-mono p-4 rounded-[14px] whitespace-pre-wrap break-words dark:bg-[#2c2c2e] dark:text-[#f5f5f7]">
                      {previewText}
                    </pre>
                  ) : (
                    <div className="py-14 text-center space-y-3">
                      <p className="text-[13.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, 'filesPreviewUnsupported')}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleDownload(activeFile, previewVersion)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                      >
                        <Download className="h-4 w-4" />
                        <span>{t(locale, 'filesDownloadBtn')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'versions' && (
                <div className="space-y-6">
                  {canWrite && (
                    <form
                      onSubmit={handleUploadVersionSubmit}
                      className="p-4 bg-[#f5f5f7]/70 border border-[#e5e5ea] rounded-[16px] space-y-3 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]"
                    >
                      <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {t(locale, 'filesUploadNewVersion')} (v{activeFile.currentVersion + 1})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="file"
                          onChange={(e) => setVersionFile(e.target.files?.[0] ?? null)}
                          className="w-full text-[12.5px] text-[#424245] file:me-3 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:text-[12px] file:font-medium file:bg-white file:text-[#1d1d1f] dark:text-[#d1d1d6]"
                        />
                        <input
                          value={versionNote}
                          onChange={(e) => setVersionNote(e.target.value)}
                          placeholder={t(locale, 'filesChangeNotePh')}
                          className="w-full h-9 px-3.5 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                      </div>
                      {versionError && (
                        <div className="text-[12px] text-rose-700 dark:text-rose-400">
                          {translateError(locale, versionError)}
                        </div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={!versionFile || versionBusy}
                          className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                        >
                          {versionBusy
                            ? t(locale, 'filesUploadingEllipsis')
                            : t(locale, 'filesUploadNewVersion')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-[#f5f5f7] border border-[#e5e5ea] rounded-[16px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
                    {activeFile.versions.map((ver) => (
                      <div
                        key={ver.id}
                        className="px-4 py-3 flex items-center justify-between gap-4 bg-white dark:bg-[#1c1c1e]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13.5px]">
                            <span className="font-mono font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                              v{ver.versionNumber}
                            </span>
                            {ver.versionNumber === activeFile.currentVersion && (
                              <span className="text-[11.5px] font-medium text-[#0071e3] dark:text-[#2997ff]">
                                · {t(locale, 'filesCurrentVersion')}
                              </span>
                            )}
                            <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                              {formatBytes(ver.sizeBytes)}
                            </span>
                          </div>
                          {ver.changeNote && (
                            <p className="text-[12.5px] text-[#424245] mt-0.5 dark:text-[#d1d1d6]">
                              {ver.changeNote}
                            </p>
                          )}
                          <div className="text-[11.5px] text-[#86868b] mt-0.5 tabular-nums dark:text-[#8e8e93]">
                            {t(locale, 'filesUploadedBy')}: {ver.uploadedByName} ·{' '}
                            {formatDate(ver.createdAt, calendar, locale)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewVersion(ver.versionNumber);
                              setDetailTab('preview');
                            }}
                            className="px-3 py-1 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                          >
                            {t(locale, 'filesPreviewBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDownload(activeFile, ver.versionNumber)
                            }
                            className="px-3 py-1 text-[12px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] rounded-full dark:text-[#2997ff] dark:hover:bg-[#2c2c2e]"
                          >
                            {t(locale, 'filesDownloadBtn')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detailTab === 'meta' && (
                <form onSubmit={handleSaveMeta} className="space-y-4 max-w-xl">
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'filesRenameFileLabel')}
                    </label>
                    <input
                      disabled={!canWrite}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'filesTargetFolder')}
                    </label>
                    <select
                      disabled={!canWrite}
                      value={editFolderId}
                      onChange={(e) => setEditFolderId(e.target.value)}
                      className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    >
                      <option value="">{t(locale, 'filesRootFolder')}</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                        {t(locale, 'filesLinkTypeLabel')}
                      </label>
                      <select
                        disabled={!canWrite}
                        value={editEntityType}
                        onChange={(e) => {
                          setEditEntityType(e.target.value as LinkedEntityType | '');
                          setEditEntityId('');
                          setEditEntityLabel('');
                        }}
                        className="w-full h-10 px-4 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      >
                        <option value="">{t(locale, 'filesLinkNone')}</option>
                        <option value="party">{t(locale, 'filesLinkParty')}</option>
                        <option value="project">{t(locale, 'filesLinkProject')}</option>
                        <option value="order">{t(locale, 'filesLinkOrder')}</option>
                        <option value="invoice">{t(locale, 'filesLinkInvoice')}</option>
                      </select>
                    </div>

                    {editEntityType && (
                      <div>
                        <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                          {t(locale, 'filesLinkRecordLabel')}
                        </label>
                        {renderEntityPicker(
                          editEntityType,
                          editEntityId,
                          editEntityLabel,
                          (id, lbl) => {
                            setEditEntityId(id);
                            setEditEntityLabel(lbl);
                          },
                        )}
                      </div>
                    )}
                  </div>

                  {metaError && (
                    <div className="text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] px-3.5 py-2 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                      {translateError(locale, metaError)}
                    </div>
                  )}

                  {canWrite && (
                    <div className="flex items-center justify-between pt-3 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <button
                        type="button"
                        onClick={() => void handleDeleteFile(activeFile.id)}
                        className="px-4 py-2 text-[13px] font-medium text-rose-600 hover:bg-rose-50 rounded-full dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        {t(locale, 'filesDeleteFileBtn')}
                      </button>
                      <button
                        type="submit"
                        disabled={metaBusy}
                        className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                      >
                        {t(locale, 'filesSaveMetaBtn')}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
