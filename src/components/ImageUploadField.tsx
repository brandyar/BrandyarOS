import React, { useCallback, useRef, useState } from 'react';
import {
  Check,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useWorkspace } from '../store/useWorkspaceStore';
import {
  apiDeleteWorkspaceMedia,
  apiListWorkspaceMedia,
  apiUploadWorkspaceMedia,
  type MediaCategory,
  type WorkspaceMediaItem,
} from '../lib/api';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const CATEGORY_LABELS: Record<MediaCategory, { fa: string; en: string }> = {
  logos: { fa: 'لوگو و برند', en: 'Logos' },
  products: { fa: 'محصولات', en: 'Products' },
  blog: { fa: 'وبلاگ', en: 'Blog' },
  sections: { fa: 'بخش‌های سایت', en: 'Sections' },
  seo: { fa: 'سئو و شبکه‌های اجتماعی', en: 'SEO & Social' },
  general: { fa: 'عمومی', en: 'General' },
};

function formatFileSize(bytes: number, isFa: boolean): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} ${isFa ? 'مگابایت' : 'MB'}`;
}

export interface ImageUploadFieldProps {
  value: string;
  onChange: (nextUrl: string) => void;
  category: MediaCategory;
  label?: string;
  helperText?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  value,
  onChange,
  category,
  label,
  helperText,
  placeholder = 'https://...',
  disabled = false,
  compact = false,
}) => {
  const { state, authToken } = useWorkspace();
  const isFa = state.config.locale === 'fa';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  // Organization media gallery drawer state
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryScope, setGalleryScope] = useState<'category' | 'all'>(
    'category',
  );
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryItems, setGalleryItems] = useState<WorkspaceMediaItem[]>([]);
  const [galleryFolder, setGalleryFolder] = useState<string>('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const loadGallery = useCallback(
    async (scope: 'category' | 'all') => {
      if (!authToken) return;
      setGalleryLoading(true);
      setError(null);
      try {
        const res = await apiListWorkspaceMedia(
          authToken,
          scope === 'category' ? category : undefined,
        );
        setGalleryItems(res.items);
        setGalleryFolder(res.organizationFolder);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : isFa
              ? 'خطا در بارگذاری گالری سازمان'
              : 'Failed to load organization media library',
        );
      } finally {
        setGalleryLoading(false);
      }
    },
    [authToken, category, isFa],
  );

  const openGallery = () => {
    setGalleryOpen(true);
    setConfirmDeleteKey(null);
    void loadGallery(galleryScope);
  };

  const handleToggleGalleryScope = (nextScope: 'category' | 'all') => {
    setGalleryScope(nextScope);
    setConfirmDeleteKey(null);
    void loadGallery(nextScope);
  };

  const processFile = async (file: File | null | undefined) => {
    if (!file || disabled) return;
    setError(null);

    if (!authToken) {
      setError(
        isFa
          ? 'برای آپلود تصویر ابتدا وارد حساب خود شوید.'
          : 'Sign in to upload images.',
      );
      return;
    }

    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      setError(
        isFa
          ? 'فرمت فایل مجاز نیست. فقط تصاویر JPG، PNG، WebP، GIF و AVIF پشتیبانی می‌شوند.'
          : 'Unsupported format. Only JPG, PNG, WebP, GIF, and AVIF images are allowed.',
      );
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError(
        isFa
          ? 'حجم تصویر نباید بیشتر از ۶ مگابایت باشد.'
          : 'Image size must be 6 MB or less.',
      );
      return;
    }

    setIsUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Failed to read image file.'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const uploaded = await apiUploadWorkspaceMedia(authToken, {
        category,
        fileName: file.name,
        mimeType: mime,
        base64Content: dataUrl,
      });

      setPreviewFailed(false);
      onChange(uploaded.url);
      if (galleryOpen) {
        void loadGallery(galleryScope);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'آپلود تصویر ناموفق بود.'
            : 'Image upload failed.',
      );
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled || isUploading) return;
    const file = e.dataTransfer.files?.[0];
    void processFile(file);
  };

  const handleDeleteGalleryItem = async (item: WorkspaceMediaItem) => {
    if (!authToken) return;
    setDeletingKey(item.storageKey);
    try {
      await apiDeleteWorkspaceMedia(authToken, item.storageKey);
      setGalleryItems((prev) =>
        prev.filter((entry) => entry.storageKey !== item.storageKey),
      );
      if (value === item.url) {
        onChange('');
      }
      setConfirmDeleteKey(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'حذف تصویر ناموفق بود.'
            : 'Failed to delete image.',
      );
    } finally {
      setDeletingKey(null);
    }
  };

  const trimmedValue = (value || '').trim();

  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-700 dark:text-[#d1d1d6]">{label}</label>
          <div className="flex items-center gap-1.5">
            {!disabled && (
              <button
                type="button"
                onClick={openGallery}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 transition-colors dark:text-indigo-400 dark:hover:text-indigo-300"
                title={
                  isFa
                    ? 'انتخاب از گالری تصاویر سازمان'
                    : 'Choose from organization media library'
                }
              >
                <FolderOpen className="w-3 h-3" />
                <span>{isFa ? 'گالری سازمان' : 'Library'}</span>
              </button>
            )}
            {!disabled && (
              <button
                type="button"
                onClick={() => setShowUrlInput((prev) => !prev)}
                className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                  showUrlInput
                    ? 'text-slate-900 dark:text-[#f5f5f7]'
                    : 'text-slate-500 hover:text-slate-700 dark:text-[#a1a1a6]'
                }`}
                title={isFa ? 'وارد کردن لینک مستقیم تصویر' : 'Paste image URL'}
              >
                <Link2 className="w-3 h-3" />
                <span>{isFa ? 'لینک' : 'URL'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={handleFileChange}
        disabled={disabled || isUploading}
        className="hidden"
      />

      {/* Dropzone & Preview Container */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !isUploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border transition-all ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200 dark:bg-indigo-500/15'
            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-[#38383a]'
        } ${compact ? 'p-2' : 'p-2.5'}`}
      >
        {trimmedValue ? (
          <div className="flex items-center gap-3">
            <div
              className={`shrink-0 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center dark:border-[#38383a] dark:bg-[#1c1c1e] ${
                compact ? 'w-12 h-12' : 'w-16 h-16'
              }`}
            >
              {!previewFailed ? (
                <img
                  src={trimmedValue}
                  alt={label || 'Uploaded image'}
                  className="w-full h-full object-cover"
                  onError={() => setPreviewFailed(true)}
                />
              ) : (
                <ImageIcon className="w-5 h-5 text-slate-400" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  dir="ltr"
                  className="text-[11px] text-slate-600 truncate block font-mono dark:text-[#a1a1a6]"
                  title={trimmedValue}
                >
                  {trimmedValue.startsWith('/api/public/media/')
                    ? `${CATEGORY_LABELS[category][isFa ? 'fa' : 'en']} · ${trimmedValue.split('/').pop()}`
                    : trimmedValue}
                </span>
              </div>

              {!disabled && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]"
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    )}
                    <span>
                      {isUploading
                        ? isFa
                          ? 'در حال آپلود...'
                          : 'Uploading...'
                        : isFa
                          ? 'تغییر تصویر'
                          : 'Replace'}
                    </span>
                  </button>

                  {!label && (
                    <button
                      type="button"
                      onClick={openGallery}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-indigo-600 hover:bg-indigo-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-indigo-400 dark:hover:bg-indigo-500/15"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{isFa ? 'گالری' : 'Library'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      setPreviewFailed(false);
                      onChange('');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                    title={isFa ? 'حذف تصویر' : 'Remove image'}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{isFa ? 'حذف' : 'Clear'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            className={`flex ${
              compact
                ? 'flex-col items-stretch gap-2'
                : 'flex-col sm:flex-row items-center justify-between gap-2.5'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 shrink-0 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-400 dark:bg-[#1c1c1e] dark:border-[#38383a]">
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-700 truncate dark:text-[#d1d1d6]">
                  {isUploading
                    ? isFa
                      ? 'در حال آپلود فایل...'
                      : 'Uploading image...'
                    : isFa
                      ? 'تصویر را بکشید و رها کنید یا انتخاب نمایید'
                      : 'Drop an image here or upload a file'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'JPG، PNG، WebP، GIF یا AVIF (حداکثر ۶ مگابایت)'
                    : 'JPG, PNG, WebP, GIF, AVIF · up to 6 MB'}
                </p>
              </div>
            </div>

            {!disabled && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isFa ? 'آپلود تصویر' : 'Upload'}</span>
                </button>
                {!label && (
                  <>
                    <button
                      type="button"
                      onClick={openGallery}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>{isFa ? 'گالری' : 'Library'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUrlInput((prev) => !prev)}
                      className="inline-flex items-center justify-center p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#a1a1a6]"
                      title={isFa ? 'وارد کردن لینک مستقیم' : 'Paste URL'}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {showUrlInput && !disabled && (
          <div className="mt-2 pt-2 border-t border-slate-200/80">
            <input
              type="url"
              dir="ltr"
              value={value}
              onChange={(e) => {
                setPreviewFailed(false);
                onChange(e.target.value);
              }}
              placeholder={placeholder}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]"
            />
          </div>
        )}
      </div>

      {helperText && !error && (
        <p className="text-[11px] text-slate-500 dark:text-[#a1a1a6]">{helperText}</p>
      )}

      {error && (
        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {error}
        </p>
      )}

      {/* Organization Media Gallery Modal */}
      {galleryOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setGalleryOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 dark:border-[#38383a]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#f5f5f7]">
                  {isFa ? 'گالری تصاویر سازمان' : 'Organization Media Library'}
                </h3>
                {galleryFolder && (
                  <p
                    dir="ltr"
                    className="text-[11px] text-slate-500 font-mono mt-0.5 dark:text-[#a1a1a6]"
                  >
                    {galleryFolder}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setGalleryOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 dark:border-[#2c2c2e]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleGalleryScope('category')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    galleryScope === 'category'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]'
                  }`}
                >
                  {CATEGORY_LABELS[category][isFa ? 'fa' : 'en']}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleGalleryScope('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    galleryScope === 'all'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]'
                  }`}
                >
                  {isFa ? 'همه پوشه‌ها' : 'All Folders'}
                </button>
              </div>

              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 transition-colors"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isFa ? 'آپلود تصویر جدید' : 'Upload New'}</span>
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              {galleryLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-[#a1a1a6]">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs">
                    {isFa ? 'در حال بارگذاری تصاویر...' : 'Loading images...'}
                  </span>
                </div>
              ) : galleryItems.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 dark:bg-[#2c2c2e]">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-medium text-slate-700 dark:text-[#d1d1d6]">
                    {isFa
                      ? 'هنوز تصویری در این پوشه آپلود نشده است.'
                      : 'No images uploaded in this folder yet.'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#a1a1a6]">
                    {isFa
                      ? 'با کلیک روی دکمه آپلود، اولین تصویر سازمان را ذخیره کنید.'
                      : 'Click Upload New to save your first organization image.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {galleryItems.map((item) => {
                    const isSelected = trimmedValue === item.url;
                    const isConfirmingDelete =
                      confirmDeleteKey === item.storageKey;
                    return (
                      <div
                        key={item.storageKey}
                        className={`group rounded-xl border overflow-hidden bg-white transition-all flex flex-col dark:bg-[#1c1c1e] ${
                          isSelected
                            ? 'border-indigo-600 ring-2 ring-indigo-200'
                            : 'border-slate-200 hover:border-indigo-300 dark:border-[#38383a]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewFailed(false);
                            onChange(item.url);
                            setGalleryOpen(false);
                          }}
                          className="relative aspect-square bg-slate-100 overflow-hidden w-full dark:bg-[#2c2c2e]"
                        >
                          <img
                            src={item.url}
                            alt={item.fileName}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                          {isSelected && (
                            <span className="absolute top-1.5 end-1.5 w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>

                        <div className="p-2 flex items-center justify-between gap-1 border-t border-slate-100 dark:border-[#2c2c2e]">
                          <div className="min-w-0">
                            <p className="text-[10px] font-medium text-slate-700 truncate dark:text-[#d1d1d6]">
                              {CATEGORY_LABELS[item.category][isFa ? 'fa' : 'en']}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {formatFileSize(item.sizeBytes, isFa)}
                            </p>
                          </div>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={deletingKey === item.storageKey}
                                onClick={() => void handleDeleteGalleryItem(item)}
                                className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-medium hover:bg-rose-700 disabled:opacity-50"
                              >
                                {isFa ? 'حذف' : 'Yes'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-1 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                              >
                                ×
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(item.storageKey)}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                              title={isFa ? 'حذف از سرور' : 'Delete from server'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
