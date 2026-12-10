import React from 'react';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { Ban, LogOut } from 'lucide-react';
import type { PublicSettings } from '../types';
import { BrandLogo } from './BrandLogo';

export const RemovedScreen: React.FC<{ settings: PublicSettings }> = ({ settings }) => {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header
        style={{ backgroundColor: settings.headerColor || '#12213a' }}
        className="px-4 py-3.5 text-white shadow-md flex items-center justify-between"
      >
        <div className="flex items-center gap-3">
          <BrandLogo logoId={settings.logoId} accentColor={settings.accentColor} size={24} />
          <span className="text-base font-bold">{settings.appName}</span>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 p-7 text-center shadow-xl">
          <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
            <Ban className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            आपको ग्रुप में से निकाल दिया गया है
          </h2>
          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            एडमिन ने आपको ग्रुप से हटा दिया है। जब तक एडमिन आपको पुनः जोड़ें (Restore) नहीं करते, तब तक आप ऐप का उपयोग नहीं कर सकते।
          </p>
          <button
            type="button"
            onClick={async () => {
              if (Capacitor.isNativePlatform()) {
                await SocialLogin.logout({ provider: 'google' }).catch(() => {});
              }
              await signOut(auth);
            }}
            className="mt-6 w-full min-h-[48px] rounded-2xl bg-slate-900 dark:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition"
          >
            <LogOut className="h-4 w-4" />
            <span>साइन आउट करें</span>
          </button>
        </div>
      </main>
    </div>
  );
};
