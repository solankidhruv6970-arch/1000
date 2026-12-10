import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Unlock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { PublicSettings, Student } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  student: Student;
  settings: PublicSettings;
  isKeyConfigured: boolean | null;
  isAdminUnlocked: boolean;
  onSetupGroupKey: (key: string) => Promise<void>;
  onUnlockGroupKey: (key: string) => Promise<void>;
  onLockGroupKey: () => Promise<void>;
  onOpenGroupKey: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  student,
  settings,
  isKeyConfigured,
  isAdminUnlocked,
  onSetupGroupKey,
  onUnlockGroupKey,
  onLockGroupKey,
  onOpenGroupKey,
}) => {
  const [name, setName] = useState(student.name);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(student.photoUrl);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Inline Group Key unlock / setup inside Profile
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [keySuccess, setKeySuccess] = useState('');

  const accent = settings.accentColor || '#f26a1b';

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('कृपया केवल फ़ोटो फ़ाइल चुनें।');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('फ़ोटो का आकार 10 MB से कम होना चाहिए।');
      return;
    }
    setErrorMsg('');
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('कृपया अपना पूरा नाम दर्ज करें।');
      return;
    }

    setSaving(true);
    try {
      let nextPhotoUrl = student.photoUrl;
      if (photoFile) {
        const safeName = `${Date.now()}_${photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storageRef = ref(storage, `students/${student.uid}/${safeName}`);
        await uploadBytes(storageRef, photoFile);
        nextPhotoUrl = await getDownloadURL(storageRef);
      }

      await updateDoc(doc(db, 'students', student.uid), {
        name: cleanName,
        photoUrl: nextPhotoUrl,
        updatedAt: serverTimestamp(),
      });
      setPhotoFile(null);
      setSuccessMsg('आपकी प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई।');
    } catch (err) {
      setErrorMsg('प्रोफ़ाइल अपडेट करने में समस्या आई।');
      handleFirestoreError(err, OperationType.UPDATE, `students/${student.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePasteKey = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setKeyInput(clip.trim());
    } catch {
      setKeyError('पेस्ट करने की अनुमति नहीं है। कृपया टाइप करें।');
    }
  };

  const handleGroupKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError('');
    setKeySuccess('');
    const clean = keyInput.trim();
    if (!clean) {
      setKeyError('कृपया ग्रुप की दर्ज करें।');
      return;
    }
    if (!isKeyConfigured && clean.length < 6) {
      setKeyError('ग्रुप की कम से कम 6 अक्षर या अंक की होनी चाहिए।');
      return;
    }

    setKeyBusy(true);
    try {
      if (!isKeyConfigured) {
        await onSetupGroupKey(clean);
        setKeySuccess('ग्रुप की सेट हो गई और एडमिन नियंत्रण खुल गया!');
      } else {
        await onUnlockGroupKey(clean);
        setKeySuccess('ग्रुप की अनलॉक हो गई! अब आप एडमिन हैं।');
      }
      setKeyInput('');
    } catch (err) {
      console.error('Group key unlock error:', err);
      setKeyError(
        !isKeyConfigured
          ? 'ग्रुप की सेव करने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'गलत ग्रुप की दर्ज की गई है। कृपया सही सीक्रेट की डालें।'
      );
    } finally {
      setKeyBusy(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <form
        onSubmit={handleSave}
        className="rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
      >
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">मेरी प्रोफ़ाइल</h2>

        <div className="flex items-center gap-4">
          <div className="h-20 w-20 rounded-2xl bg-slate-200 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
            {photoPreview ? (
              <img
                src={photoPreview}
                alt={student.name}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-2xl font-bold text-slate-500">
                {student.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:opacity-90">
              <Camera className="h-4 w-4" />
              <span>फ़ोटो बदलें / जोड़ें</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              आप अपना नाम और फ़ोटो कभी भी बदल सकते हैं।
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            पूरा नाम
          </label>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>रोल नंबर (लॉक)</span>
          </label>
          <input
            type="text"
            readOnly
            value={student.rollNumber}
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-4 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed tabular-nums"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>एनरोलमेंट नंबर (लॉक)</span>
          </label>
          <input
            type="text"
            readOnly
            value={student.enrollmentNumber}
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-4 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed tabular-nums"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>फ़ोन नंबर (लॉक)</span>
          </label>
          <input
            type="text"
            readOnly
            value={student.phone}
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-4 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed tabular-nums"
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
            <Lock className="h-3.5 w-3.5" />
            <span>Google ईमेल (लॉक)</span>
          </label>
          <input
            type="email"
            readOnly
            value={student.email}
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 px-4 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
          />
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-3 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          style={{ backgroundColor: accent }}
          className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
        >
          {saving ? 'सहेजा जा रहा है...' : 'बदलाव सहेजें'}
        </button>
      </form>

      {/* Group Key Inline Access Card */}
      <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-3.5">
          <div
            style={{ backgroundColor: accent }}
            className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shrink-0"
          >
            <KeyRound className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">ग्रुप की</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAdminUnlocked
                ? 'ग्रुप की अनलॉक है — आप विषय, छात्र, ऐप का नाम, थीम और बैकग्राउंड बदल सकते हैं'
                : isKeyConfigured === false
                ? 'पहली बार अपनी सीक्रेट ग्रुप की सेट करें और एडमिन नियंत्रण खोलें'
                : 'सीक्रेट ग्रुप की डालकर एडमिन नियंत्रण खोलें'}
            </p>
          </div>
        </div>

        {isAdminUnlocked ? (
          <div className="space-y-2.5">
            {keySuccess && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{keySuccess}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onOpenGroupKey}
                style={{ backgroundColor: accent }}
                className="min-h-[46px] px-4 rounded-xl text-sm font-bold text-white shadow-sm hover:opacity-95 flex items-center justify-center gap-2"
              >
                <KeyRound className="h-4 w-4" />
                <span>ग्रुप की सेटिंग्स खोलें</span>
              </button>
              <button
                type="button"
                onClick={() => onLockGroupKey()}
                className="min-h-[46px] px-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm font-bold text-red-600 dark:text-red-400 flex items-center justify-center gap-2"
              >
                <Lock className="h-4 w-4" />
                <span>ग्रुप की लॉक करें</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleGroupKeySubmit} className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="सीक्रेट ग्रुप की डालें..."
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center text-slate-500"
                  aria-label="दिखाएं या छिपाएं"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={handlePasteKey}
                className="min-h-[46px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                title="पेस्ट करें"
              >
                <ClipboardPaste className="h-4 w-4" />
              </button>
            </div>

            {keyError && (
              <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-3 text-xs font-medium text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{keyError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={keyBusy || isKeyConfigured === null}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[46px] rounded-xl text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Unlock className="h-4 w-4" />
              <span>
                {keyBusy
                  ? 'जाँच हो रही है...'
                  : isKeyConfigured === false
                  ? 'ग्रुप की सेट करें व अनलॉक करें'
                  : 'ग्रुप की अनलॉक करें'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenGroupKey}
              className="w-full min-h-[40px] rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              सुझाई गई की व पूरी ग्रुप की स्क्रीन देखें
            </button>
          </form>
        )}
      </div>

      <PWAInstallButton />
    </div>
  );
};
