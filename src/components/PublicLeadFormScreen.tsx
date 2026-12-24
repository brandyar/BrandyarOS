import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { PublicLeadFormDetails } from '../lib/api';
import { pickText } from '../lib/format';
import { t, translateError } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { Locale } from '../types/os';

interface PublicLeadFormScreenProps {
  slug: string;
  onBackToLogin: () => void;
}

export function PublicLeadFormScreen({
  slug,
  onBackToLogin,
}: PublicLeadFormScreenProps) {
  const {
    authLocale,
    setAuthLocale,
    languages,
    fetchPublicLeadForm,
    submitPublicLeadForm,
  } = useWorkspace();

  const [details, setDetails] = useState<PublicLeadFormDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    fetchPublicLeadForm(slug)
      .then((res) => setDetails(res))
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : 'Lead form not found.'),
      )
      .finally(() => setLoading(false));
  }, [slug, fetchPublicLeadForm]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitPublicLeadForm(slug, {
        name: name.trim(),
        company: company.trim() || undefined,
        email: email.trim(),
        phone: phone.trim() || undefined,
        city: city.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setSubmitted(true);
      setName('');
      setCompany('');
      setEmail('');
      setPhone('');
      setCity('');
      setNotes('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit form.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col justify-between p-4 sm:p-8 dark:bg-[#111113] dark:text-[#f5f5f7]">
      <div className="max-w-xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToLogin}
          className="text-[13px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
        >
          {t(authLocale, 'pubLeadFormBackToLogin')}
        </button>

        <div className="inline-flex flex-wrap gap-0.5 p-1 bg-white border border-[#d2d2d7]/70 rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          {languages.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => setAuthLocale(lang.code as Locale)}
              className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                authLocale === lang.code
                  ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {lang.nameNative}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-xl w-full mx-auto my-8 bg-white border border-[#d2d2d7]/80 rounded-[24px] p-7 sm:p-9 shadow-[0_12px_40px_rgba(0,0,0,0.06)] space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/80">
        {loading ? (
          <div className="py-12 text-center text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(authLocale, 'pubLeadFormLoading')}
          </div>
        ) : loadError || !details ? (
          <div className="py-10 text-center space-y-4">
            <div className="text-[15px] font-medium text-rose-700 dark:text-rose-400">
              {loadError
                ? translateError(authLocale, loadError)
                : t(authLocale, 'pubLeadFormNotFound')}
            </div>
            <button
              type="button"
              onClick={onBackToLogin}
              className="px-5 py-2.5 text-[13.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
            >
              {t(authLocale, 'pubLeadFormBackToLogin')}
            </button>
          </div>
        ) : submitted ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto dark:bg-emerald-500/15 dark:text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="font-display text-[22px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(authLocale, 'pubLeadFormSuccessTitle')}
            </h1>
            <p className="text-[14px] text-[#6e6e73] max-w-md mx-auto dark:text-[#a1a1a6]">
              {t(authLocale, 'pubLeadFormSuccessDesc')}
            </p>
            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="px-5 py-2.5 text-[13.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              {t(authLocale, 'pubLeadFormSubmitAnother')}
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-1.5 border-b border-[#f5f5f7] pb-5 dark:border-[#2c2c2e]">
              <div className="text-[12px] font-medium text-[#0066cc] dark:text-[#2997ff]">
                {t(authLocale, 'brand')}
              </div>
              <h1 className="font-display text-[24px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
                {pickText(details.title, authLocale)}
              </h1>
              {details.description && (
                <p className="text-[14px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {details.description}
                </p>
              )}
            </div>

            {submitError && (
              <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                {translateError(authLocale, submitError)}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'pubLeadFormNameLabel')}
                  </label>
                  <input
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'pubLeadFormCompanyLabel')}
                  </label>
                  <input
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'emailLabel')}
                  </label>
                  <input
                    required
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'phoneLabel')}
                  </label>
                  <input
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(authLocale, 'city')}
                </label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(authLocale, 'notesLabel')}
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t(authLocale, 'pubLeadFormNotesPlaceholder')}
                  className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !name.trim() || !email.trim()}
                className="w-full py-3 px-5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.99] disabled:opacity-60 transition-all"
              >
                {submitting
                  ? t(authLocale, 'pubLeadFormSubmitting')
                  : t(authLocale, 'pubLeadFormSubmitBtn')}
              </button>
            </form>
          </>
        )}
      </div>

      <div className="text-center text-[12px] text-[#86868b] dark:text-[#8e8e93]">
        {t(authLocale, 'brand')}
      </div>
    </div>
  );
}
