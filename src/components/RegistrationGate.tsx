import React, { useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, OperationType, handleFirestoreError, storage } from '../firebase';
import { normalizePhone } from '../utils/format';
import { BrandLogo } from './BrandLogo';
import type { PublicSettings } from '../types';
import { Camera, LogOut, AlertCircle, CheckCircle2, UserCheck } from 'lucide-react';

interface RegistrationGateProps {
  user: User;
  settings: PublicSettings;
  onRegistered: () => void;
}

export const RegistrationGate: React.FC<RegistrationGateProps> = ({
  user,
  settings,
  onRegistered,
}) => {
  const [name, setName] = useState(user.displayName || '');
  const [rollNumber, setRollNumber] = useState('');
  const [enrollmentNumber, setEnrollmentNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>(user.photoURL || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('कृपया केवल फ़ोटो (इमेज) फ़ाइल चुनें।');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('फ़ोटो का आकार 10 MB से कम होना चाहिए।');
      return;
    }
    setError('');
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const cleanRoll = rollNumber.trim();
    const cleanEnroll = enrollmentNumber.trim();
    const cleanPhone = normalizePhone(phone);

    if (!cleanName || !cleanRoll || !cleanEnroll || !cleanPhone) {
      setError('कृपया नाम, रोल नंबर, एनरोलमेंट नंबर और फ़ोन नंबर सभी भरें।');
      return;
    }
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      setError('कृपया सही 10 से 15 अंकों का फ़ोन नंबर दर्ज करें।');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Check phone number uniqueness in phone_index
      const phoneDocRef = doc(db, 'phone_index', cleanPhone);
      const existingPhoneSnap = await getDoc(phoneDocRef).catch((err) => {
        handleFirestoreError(err, OperationType.GET, `phone_index/${cleanPhone}`);
      });

      if (existingPhoneSnap && existingPhoneSnap.exists()) {
        const ownerUid = existingPhoneSnap.data()?.uid;
        if (ownerUid !== user.uid) {
          setError('यह फ़ोन नंबर पहले से किसी दूसरे छात्र के खाते में उपयोग हो रहा है। कृपया अपना सही फ़ोन नंबर दर्ज करें।');
          setSubmitting(false);
          return;
        }
      }

      // 2. Upload optional profile photo to Firebase Storage
      let finalPhotoUrl = user.photoURL || '';
      if (photoFile) {
        try {
          const safeName = `${Date.now()}_${photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const storageRef = ref(storage, `students/${user.uid}/${safeName}`);
          await uploadBytes(storageRef, photoFile);
          finalPhotoUrl = await getDownloadURL(storageRef);
        } catch (storageErr) {
          console.error('Storage upload warning:', storageErr);
          setError('फ़ोटो अपलोड करने में समस्या आई। आप बिना फ़ोटो के भी प्रोफ़ाइल सेव कर सकते हैं और बाद में मेन्यू से जोड़ सकते हैं।');
          setSubmitting(false);
          return;
        }
      }

      // 3. Atomic batch write: phone_index + students/{uid}
      const batch = writeBatch(db);
      batch.set(phoneDocRef, {
        uid: user.uid,
        phone: cleanPhone,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'students', user.uid), {
        uid: user.uid,
        name: cleanName,
        rollNumber: cleanRoll,
        enrollmentNumber: cleanEnroll,
        phone: cleanPhone,
        email: user.email || '',
        photoUrl: finalPhotoUrl,
        isCallBlocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      onRegistered();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('already exists') || msg.includes('PERMISSION_DENIED')) {
        setError('डेटा सहेजा नहीं जा सका। कृपया सुनिश्चित करें कि यह फ़ोन नंबर पहले से उपयोग में नहीं है।');
      } else {
        setError('प्रोफ़ाइल सहेजने में त्रुटि हुई। कृपया पुनः प्रयास करें।');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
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
            <p className="text-xs text-white/75 truncate">छात्र पंजीकरण</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
        >
          <LogOut className="h-4 w-4" />
          <span>बाहर निकलें</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: `${settings.accentColor || '#f26a1b'}20`, color: settings.accentColor || '#f26a1b' }}
              className="h-11 w-11 rounded-2xl flex items-center justify-center shrink-0"
            >
              <UserCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                अपना छात्र विवरण भरें
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                आगे बढ़ने के लिए यह जानकारी एक बार भरना अनिवार्य है।
              </p>
            </div>
          </div>

          {/* Optional Profile Photo */}
          <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70">
            <div className="h-16 w-16 rounded-2xl bg-slate-200 dark:bg-slate-700 overflow-hidden flex items-center justify-center shrink-0">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="प्रोफ़ाइल फ़ोटो"
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-xl font-bold text-slate-500 dark:text-slate-300">
                  {name ? name.charAt(0).toUpperCase() : '?'}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                प्रोफ़ाइल फ़ोटो (वैकल्पिक)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                आप इसे अभी छोड़ सकते हैं और बाद में मेन्यू से जोड़ सकते हैं।
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">
                  <Camera className="h-3.5 w-3.5" />
                  <span>फ़ोटो चुनें</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>
                {photoFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview('');
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    हटाएं
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              पूरा नाम *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="उदा. ध्रुव सोलंकी"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                रोल नंबर *
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="उदा. 12"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                एनरोलमेंट नंबर *
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={enrollmentNumber}
                onChange={(e) => setEnrollmentNumber(e.target.value)}
                placeholder="उदा. 246120319001"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              फ़ोन नंबर * (प्रति खाता एक नंबर)
            </label>
            <input
              type="tel"
              required
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10 अंकों का मोबाइल नंबर"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Google ईमेल (स्वचालित)
            </label>
            <input
              type="email"
              readOnly
              value={user.email || ''}
              className="w-full min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 px-4 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-3.5 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            नोट: सहेजने के बाद रोल नंबर, एनरोलमेंट नंबर, फ़ोन नंबर और ईमेल लॉक हो जाएंगे — बाद में केवल आप अपना नाम व फ़ोटो बदल सकेंगे।
          </p>

          <button
            type="submit"
            disabled={submitting}
            style={{ backgroundColor: settings.accentColor || '#f26a1b' }}
            className="w-full min-h-[52px] rounded-2xl px-5 py-3.5 text-base font-bold text-white shadow-md hover:opacity-95 active:scale-[0.99] transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{submitting ? 'सहेजा जा रहा है...' : 'प्रोफ़ाइल सहेजें और आगे बढ़ें'}</span>
          </button>
        </form>
      </main>
    </div>
  );
};
