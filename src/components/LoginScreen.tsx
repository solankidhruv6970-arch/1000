import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import type { PublicSettings } from '../types';
import { ShieldCheck, Moon, Sun, AlertCircle } from 'lucide-react';

interface LoginScreenProps {
  settings: PublicSettings;
  isDark: boolean;
  onToggleDark: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  settings,
  isDark,
  onToggleDark,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('साइन-इन विंडो बंद कर दी गई। कृपया फिर से प्रयास करें।');
      } else if (code === 'auth/popup-blocked') {
        setError('ब्राउज़र ने पॉप-अप ब्लॉक कर दिया। कृपया पॉप-अप की अनुमति दें।');
      } else if (code === 'auth/unauthorized-domain') {
        setError('यह डोमेन Firebase में अधिकृत नहीं है। कृपया Firebase Auth में Authorized Domains जोड़ें।');
      } else {
        setError('साइन इन करने में समस्या आई। कृपया इंटरनेट जाँचकर पुनः प्रयास करें।');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header
        style={{ backgroundColor: settings.headerColor || '#12213a' }}
        className="px-4 py-3.5 text-white shadow-md flex items-center justify-between"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <BrandLogo logoId={settings.logoId} accentColor={settings.accentColor} size={24} />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold truncate">{settings.appName}</h1>
            <p className="text-xs text-white/75 truncate">{settings.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleDark}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 transition"
          aria-label="थीम बदलें"
        >
          {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 shadow-xl">
          <div className="mx-auto mb-5 h-16 w-16 rounded-2xl bg-[#12213a] flex items-center justify-center shadow-inner">
            <BrandLogo logoId={settings.logoId} accentColor={settings.accentColor} size={38} />
          </div>

          <h2 className="text-2xl font-bold text-center text-slate-900 dark:text-white text-balance">
            {settings.appName} में आपका स्वागत है
          </h2>
          <p className="mt-2 text-sm text-center text-slate-600 dark:text-slate-300 leading-relaxed">
            डिप्लोमा मैकेनिकल इंजीनियरिंग के अध्याय, PDF, फ़ोटो, ग्रुप चैट और कॉल का उपयोग करने के लिए अपने Google खाते से साइन इन करें।
          </p>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-3.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleSignIn}
            style={{ backgroundColor: settings.accentColor || '#f26a1b' }}
            className="mt-6 w-full min-h-[52px] rounded-2xl px-5 py-3.5 text-base font-bold text-white shadow-md hover:opacity-95 active:scale-[0.99] transition flex items-center justify-center gap-3 disabled:opacity-60"
          >
            <svg className="h-5 w-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{loading ? 'साइन इन हो रहा है...' : 'Google से साइन इन करें'}</span>
          </button>

          <div className="mt-4">
            <PWAInstallButton />
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>साइन इन करने पर आप अपना Google खाता चुन सकेंगे</span>
          </div>
        </div>
      </main>
    </div>
  );
};
