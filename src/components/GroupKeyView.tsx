import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Phone,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Unlock,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  ACCENT_SWATCHES,
  BG_PRESETS,
  resolveBgStyle,
  THEME_PRESETS,
} from '../constants/themes';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type {
  ActivityLog,
  PublicSettings,
  RemovedStudent,
  Student,
} from '../types';
import { generateSalt, generateSuggestedKeys, sha256SaltedBase64 } from '../utils/crypto';
import { formatHindiDateTime, normalizePhone } from '../utils/format';
import { BrandLogo } from './BrandLogo';

interface GroupKeyViewProps {
  currentStudent: Student;
  isKeyConfigured: boolean | null;
  isAdminUnlocked: boolean;
  onSetupGroupKey: (key: string) => Promise<void>;
  onUnlockGroupKey: (key: string) => Promise<void>;
  onLockGroupKey: () => Promise<void>;
  settings: PublicSettings;
  students: Student[];
}

export const GroupKeyView: React.FC<GroupKeyViewProps> = ({
  currentStudent,
  isKeyConfigured,
  isAdminUnlocked,
  onSetupGroupKey,
  onUnlockGroupKey,
  onLockGroupKey,
  settings,
  students,
}) => {
  // Unlock / First-time setup state
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(() => generateSuggestedKeys(10));
  const [keyError, setKeyError] = useState('');
  const [keySuccess, setKeySuccess] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [busyKey, setBusyKey] = useState(false);

  // Admin sub-tabs
  const [adminTab, setAdminTab] = useState<'appearance' | 'students' | 'activity'>('appearance');

  // Appearance draft state
  const [draft, setDraft] = useState<PublicSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [uploadingBg, setUploadingBg] = useState<'app' | 'chat' | null>(null);

  // Change key state inside unlocked panel
  const [newKeyInput, setNewKeyInput] = useState('');
  const [showNewKey, setShowNewKey] = useState(false);

  // Admin management data
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [removedList, setRemovedList] = useState<RemovedStudent[]>([]);
  const [adminError, setAdminError] = useState('');

  // Edit student modal
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editName, setEditName] = useState('');
  const [editRoll, setEditRoll] = useState('');
  const [editEnroll, setEditEnroll] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [savingStudentEdit, setSavingStudentEdit] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  // Admin-only listeners when unlocked via Group Key
  useEffect(() => {
    if (!isAdminUnlocked) return;

    const unsubActivity = onSnapshot(
      query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => {
        setActivityLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activity')
    );

    const unsubRemoved = onSnapshot(
      query(collection(db, 'removed'), orderBy('removedAt', 'desc'), limit(100)),
      (snap) => {
        setRemovedList(snap.docs.map((d) => d.data() as RemovedStudent));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'removed')
    );

    return () => {
      unsubActivity();
      unsubRemoved();
    };
  }, [isAdminUnlocked]);

  const accent = draft.accentColor || settings.accentColor || '#f26a1b';

  const handleCopyText = async (val: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      setKeyError('क्लिपबोर्ड पर कॉपी नहीं हो सका।');
    }
  };

  const handlePasteTo = async (setter: (v: string) => void) => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setter(clip.trim());
    } catch {
      setKeyError('पेस्ट करने की अनुमति नहीं है। कृपया टाइप करें।');
    }
  };

  const validateNewKey = (val: string): string | null => {
    if (val.length < 6) return 'ग्रुप की कम से कम 6 अक्षर या अंक की होनी चाहिए।';
    return null;
  };

  const handleCreateFirstKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError('');
    setKeySuccess('');
    const clean = keyInput.trim();
    const invalid = validateNewKey(clean);
    if (invalid) {
      setKeyError(invalid);
      return;
    }

    setBusyKey(true);
    try {
      await onSetupGroupKey(clean);
      setKeyInput('');
      setKeySuccess('ग्रुप की सुरक्षित रूप से सेव हो गई और अनलॉक हो गई।');
    } catch (err) {
      console.error('Setup key error:', err);
      setKeyError('ग्रुप की सेव करने में त्रुटि हुई। कृपया पुनः प्रयास करें।');
    } finally {
      setBusyKey(false);
    }
  };

  const handleVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keyInput.trim();
    if (!clean) {
      setKeyError('कृपया ग्रुप की दर्ज करें।');
      return;
    }
    setKeyError('');
    setBusyKey(true);
    try {
      await onUnlockGroupKey(clean);
      setKeyInput('');
    } catch (err) {
      console.error('Verify key error:', err);
      setKeyError('गलत ग्रुप की दर्ज की गई है। कृपया पुनः प्रयास करें।');
    } finally {
      setBusyKey(false);
    }
  };

  const handleChangeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError('');
    setKeySuccess('');
    const clean = newKeyInput.trim();
    const invalid = validateNewKey(clean);
    if (invalid) {
      setKeyError(invalid);
      return;
    }
    setBusyKey(true);
    try {
      const salt = generateSalt();
      const hash = await sha256SaltedBase64(salt, clean);
      const batch = writeBatch(db);
      batch.set(doc(db, 'settings', 'groupKey'), {
        salt,
        hash,
        updatedAt: serverTimestamp(),
        updatedBy: currentStudent.uid,
      });
      batch.set(doc(db, 'settings', 'keyStatus'), {
        configured: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setNewKeyInput('');
      setKeySuccess('नई ग्रुप की सफलतापूर्वक अपडेट हो गई।');
    } catch (err) {
      setKeyError('ग्रुप की बदलने में समस्या आई।');
      handleFirestoreError(err, OperationType.WRITE, 'settings/groupKey');
    } finally {
      setBusyKey(false);
    }
  };

  const handleSaveSettings = async () => {
    setSettingsMsg('');
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'public'), {
        appName: draft.appName.trim() || 'ME Diploma Notes',
        subtitle: draft.subtitle.trim(),
        logoId: draft.logoId || 'gear',
        themePreset: draft.themePreset || 'navy-orange',
        headerColor: draft.headerColor || '#12213a',
        accentColor: draft.accentColor || '#f26a1b',
        appBg: draft.appBg || 'default',
        chatBg: draft.chatBg || 'default',
        noticeBanner: draft.noticeBanner.trim(),
        updatedAt: serverTimestamp(),
        updatedBy: currentStudent.uid,
      });
      setSettingsMsg('सभी बदलाव सफलतापूर्वक सेव हो गए!');
    } catch (err) {
      setSettingsMsg('बदलाव सेव करने में त्रुटि हुई।');
      handleFirestoreError(err, OperationType.WRITE, 'settings/public');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUploadBgImage = async (target: 'app' | 'chat', file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    setUploadingBg(target);
    try {
      const safeName = `${target}_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const storageRef = ref(storage, `backgrounds/${safeName}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setDraft((prev) => ({
        ...prev,
        [target === 'app' ? 'appBg' : 'chatBg']: url,
      }));
    } catch (err) {
      console.error(err);
      setSettingsMsg('बैकग्राउंड फ़ोटो अपलोड करने में समस्या आई।');
    } finally {
      setUploadingBg(null);
    }
  };

  const handleToggleCallBlock = async (target: Student) => {
    try {
      await updateDoc(doc(db, 'students', target.uid), {
        isCallBlocked: !target.isCallBlocked,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${target.uid}`);
    }
  };

  const handleRemoveStudent = async (target: Student) => {
    if (target.uid === currentStudent.uid) return;
    try {
      await setDoc(doc(db, 'removed', target.uid), {
        uid: target.uid,
        name: target.name,
        rollNumber: target.rollNumber,
        enrollmentNumber: target.enrollmentNumber,
        email: target.email,
        phone: target.phone,
        photoUrl: target.photoUrl || '',
        removedAt: serverTimestamp(),
        removedBy: currentStudent.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `removed/${target.uid}`);
    }
  };

  const handleRestoreStudent = async (rem: RemovedStudent) => {
    try {
      await deleteDoc(doc(db, 'removed', rem.uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `removed/${rem.uid}`);
    }
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setEditName(s.name);
    setEditRoll(s.rollNumber);
    setEditEnroll(s.enrollmentNumber);
    setEditPhone(s.phone);
    setEditEmail(s.email);
    setAdminError('');
  };

  const handleSaveStudentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    const cleanPhone = normalizePhone(editPhone);
    if (!editName.trim() || !editRoll.trim() || !editEnroll.trim() || cleanPhone.length < 6) {
      setAdminError('कृपया सभी छात्र विवरण सही भरें।');
      return;
    }

    setSavingStudentEdit(true);
    setAdminError('');
    try {
      const batch = writeBatch(db);
      if (cleanPhone !== editingStudent.phone) {
        const newPhoneSnap = await getDoc(doc(db, 'phone_index', cleanPhone));
        if (newPhoneSnap.exists() && newPhoneSnap.data()?.uid !== editingStudent.uid) {
          setAdminError('यह फ़ोन नंबर किसी दूसरे छात्र के पास है।');
          setSavingStudentEdit(false);
          return;
        }
        batch.delete(doc(db, 'phone_index', editingStudent.phone));
        batch.set(doc(db, 'phone_index', cleanPhone), {
          uid: editingStudent.uid,
          phone: cleanPhone,
          createdAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'students', editingStudent.uid), {
        name: editName.trim(),
        rollNumber: editRoll.trim(),
        enrollmentNumber: editEnroll.trim(),
        phone: cleanPhone,
        email: editEmail.trim(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setEditingStudent(null);
    } catch (err) {
      setAdminError('छात्र विवरण अपडेट करने में त्रुटि हुई।');
      handleFirestoreError(err, OperationType.UPDATE, `students/${editingStudent.uid}`);
    } finally {
      setSavingStudentEdit(false);
    }
  };

  // ---------------- LOADING STATE ----------------
  if (isKeyConfigured === null) {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-8 text-center text-sm text-slate-500">
        ग्रुप की स्थिति जाँची जा रही है...
      </div>
    );
  }

  // ---------------- FIRST-TIME KEY SETUP ----------------
  if (!isKeyConfigured) {
    return (
      <div className="max-w-lg mx-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3.5">
          <div
            style={{ backgroundColor: accent }}
            className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shrink-0"
          >
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              पहली बार ग्रुप की सेट करें
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              सुरक्षा के लिए केवल इसका सॉल्टेड SHA-256 हैश सेव किया जाएगा। जिसे भी यह की पता होगी, वही एडमिन बन सकेगा।
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateFirstKey} className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="अपनी सीक्रेट ग्रुप की दर्ज करें (कम से कम 6 अक्षर/अंक)"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-4 pr-11 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-slate-500"
                aria-label="दिखाएं या छिपाएं"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleCopyText(keyInput)}
              className="min-h-[48px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
              title="कॉपी करें"
            >
              {copiedKey ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => handlePasteTo(setKeyInput)}
              className="min-h-[48px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
              title="पेस्ट करें"
            >
              <ClipboardPaste className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                सुझाई गई की (चुनने के लिए टैप करें):
              </span>
              <button
                type="button"
                onClick={() => setSuggestions(generateSuggestedKeys(10))}
                style={{ color: accent }}
                className="text-xs font-bold flex items-center gap-1"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>और सुझाव दिखाएं</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setKeyInput(s);
                    setShowKey(true);
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {keyError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{keyError}</p>
          )}

          <button
            type="submit"
            disabled={busyKey}
            style={{ backgroundColor: accent }}
            className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
          >
            {busyKey ? 'सेव हो रहा है...' : 'ग्रुप की सेट करें व खोलें'}
          </button>
        </form>
      </div>
    );
  }

  // ---------------- UNLOCK PROMPT ----------------
  if (!isAdminUnlocked) {
    return (
      <div className="max-w-md mx-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3.5">
          <div
            style={{ backgroundColor: accent }}
            className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shrink-0"
          >
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">ग्रुप की अनलॉक करें</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              एडमिन नियंत्रण (विषय जोड़ना, छात्र प्रबंधन, थीम व बैकग्राउंड) खोलने के लिए अपनी सीक्रेट ग्रुप की दर्ज करें।
            </p>
          </div>
        </div>

        <form onSubmit={handleVerifyKey} className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                required
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="सीक्रेट ग्रुप की दर्ज करें..."
                className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-4 pr-11 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-slate-500"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => handlePasteTo(setKeyInput)}
              className="min-h-[48px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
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
            disabled={busyKey}
            style={{ backgroundColor: accent }}
            className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-md flex items-center justify-center gap-2"
          >
            <Unlock className="h-4 w-4" />
            <span>{busyKey ? 'जाँच हो रही है...' : 'ग्रुप की अनलॉक करें'}</span>
          </button>
        </form>
      </div>
    );
  }

  // ---------------- UNLOCKED ADMIN CONSOLE ("ग्रुप की") ----------------
  const appPreviewBg = resolveBgStyle(draft.appBg);
  const chatPreviewBg = resolveBgStyle(draft.chatBg);

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            style={{ backgroundColor: accent }}
            className="h-11 w-11 rounded-2xl text-white flex items-center justify-center shrink-0"
          >
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              ग्रुप की — एडमिन नियंत्रण
            </h2>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
              अनलॉक है · आप सभी सेटिंग्स, छात्र और विषय नियंत्रित कर सकते हैं
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onLockGroupKey()}
          className="min-h-[42px] px-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5"
        >
          <Lock className="h-4 w-4" />
          <span>ग्रुप की लॉक करें</span>
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setAdminTab('appearance')}
          style={adminTab === 'appearance' ? { backgroundColor: accent, color: '#fff' } : {}}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition px-2 ${
            adminTab === 'appearance' ? 'shadow-sm' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          ऐप और थीम
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('students')}
          style={adminTab === 'students' ? { backgroundColor: accent, color: '#fff' } : {}}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition px-2 ${
            adminTab === 'students' ? 'shadow-sm' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          छात्र प्रबंधन ({students.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('activity')}
          style={adminTab === 'activity' ? { backgroundColor: accent, color: '#fff' } : {}}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition px-2 ${
            adminTab === 'activity' ? 'shadow-sm' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          लॉगिन गतिविधि
        </button>
      </div>

      {/* TAB 1: APPEARANCE & GROUP KEY CHANGE */}
      {adminTab === 'appearance' && (
        <div className="space-y-5">
          {/* Logo + Title + Subtitle */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ऐप लोगो, नाम और उपशीर्षक
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { id: 'gear', label: 'मैकेनिकल गियर' },
                { id: 'compass', label: 'CAD कंपास' },
                { id: 'turbine', label: 'टर्बाइन रोटर' },
                { id: 'shield', label: 'इंजीनियरिंग शील्ड' },
              ].map((logo) => (
                <button
                  key={logo.id}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, logoId: logo.id }))}
                  style={
                    draft.logoId === logo.id
                      ? { borderColor: accent, backgroundColor: `${accent}12` }
                      : {}
                  }
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col items-center gap-2 text-center"
                >
                  <div
                    style={{ backgroundColor: draft.headerColor }}
                    className="h-11 w-11 rounded-xl flex items-center justify-center"
                  >
                    <BrandLogo logoId={logo.id} accentColor={accent} size={24} />
                  </div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {logo.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Live Header Preview */}
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-3.5 space-y-2">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                लाइव टेस्ट प्रीव्यू
              </p>
              <div
                style={{ backgroundColor: draft.headerColor }}
                className="rounded-xl px-4 py-3 text-white flex items-center justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo logoId={draft.logoId} accentColor={accent} size={24} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{draft.appName || 'ME Diploma Notes'}</p>
                    <p className="text-[11px] text-white/75 truncate">{draft.subtitle}</p>
                  </div>
                </div>
                <span
                  style={{ backgroundColor: accent }}
                  className="rounded-lg px-2.5 py-1 text-[11px] font-bold"
                >
                  लाइव टेस्ट
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ऐप का नाम बदलें
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={draft.appName}
                  onChange={(e) => setDraft((p) => ({ ...p, appName: e.target.value }))}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  उपशीर्षक (सबटाइटल) बदलें
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.subtitle}
                  onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* App Background Picker */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                ऐप के पीछे का बैकग्राउंड बदलें
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                पूरी ऐप के पीछे दिखने वाला बैकग्राउंड फ़ोटो चुनें
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <label
                style={{ backgroundColor: accent }}
                className="min-h-[42px] px-4 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                <span>{uploadingBg === 'app' ? 'अपलोड हो रहा है...' : 'गैलरी से फ़ोटो चुनें'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleUploadBgImage('app', e.target.files?.[0])}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, appBg: 'default' }))}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                सादा डिफ़ॉल्ट रखें
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {BG_PRESETS.map((bg) => {
                const selected = draft.appBg === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, appBg: bg.id }))}
                    style={selected ? { borderColor: accent } : {}}
                    className={`rounded-2xl overflow-hidden border-2 text-left transition ${
                      selected ? 'ring-2 ring-offset-1' : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div
                      style={bg.cssStyle ? { backgroundImage: bg.cssStyle } : undefined}
                      className="h-20 w-full relative bg-slate-200"
                    >
                      {bg.imageUrl && (
                        <img
                          src={bg.imageUrl}
                          alt={bg.label}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="p-1.5 text-[10px] font-semibold truncate text-slate-800 dark:text-slate-200">
                      {bg.label}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Live App BG Preview */}
            <div
              style={appPreviewBg}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-100 dark:bg-slate-800 space-y-2"
            >
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-300 bg-white/80 dark:bg-slate-900/80 inline-block px-2 py-0.5 rounded-md">
                टेस्टिंग प्रीव्यू — ऐप बैकग्राउंड
              </p>
              <div className="rounded-xl bg-white/95 dark:bg-slate-900/95 p-3 flex items-center justify-between shadow-sm">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    थर्मोडायनामिक्स (नमूना विषय)
                  </p>
                  <p className="text-[11px] text-slate-500">4 PDF · 6 फ़ोटो</p>
                </div>
                <span
                  style={{ backgroundColor: accent }}
                  className="px-3 py-1 rounded-lg text-xs font-bold text-white"
                >
                  खोलें
                </span>
              </div>
            </div>
          </div>

          {/* Chat Background Picker */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                चैट स्क्रीन का बैकग्राउंड बदलें
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ग्रुप चैट स्क्रीन के पीछे दिखने वाला बैकग्राउंड चुनें
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <label
                style={{ backgroundColor: accent }}
                className="min-h-[42px] px-4 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                <span>{uploadingBg === 'chat' ? 'अपलोड हो रहा है...' : 'गैलरी से चैट फ़ोटो चुनें'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleUploadBgImage('chat', e.target.files?.[0])}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, chatBg: 'default' }))}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                सादा डिफ़ॉल्ट रखें
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {BG_PRESETS.map((bg) => {
                const selected = draft.chatBg === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, chatBg: bg.id }))}
                    style={selected ? { borderColor: accent } : {}}
                    className={`rounded-2xl overflow-hidden border-2 text-left transition ${
                      selected ? 'ring-2 ring-offset-1' : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div
                      style={bg.cssStyle ? { backgroundImage: bg.cssStyle } : undefined}
                      className="h-20 w-full relative bg-slate-200"
                    >
                      {bg.imageUrl && (
                        <img
                          src={bg.imageUrl}
                          alt={bg.label}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="p-1.5 text-[10px] font-semibold truncate text-slate-800 dark:text-slate-200">
                      {bg.label}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Live Chat BG Preview */}
            <div
              style={chatPreviewBg}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-100 dark:bg-slate-800 space-y-2"
            >
              <div className="max-w-[75%] rounded-2xl bg-white/95 dark:bg-slate-900/95 p-2.5 text-xs shadow-sm">
                <p style={{ color: accent }} className="font-bold">
                  राहुल · रोल 12
                </p>
                <p className="text-slate-800 dark:text-slate-100">
                  नमस्ते! आज के मैकेनिकल नोट्स भेज दो।
                </p>
              </div>
              <div className="max-w-[75%] ml-auto rounded-2xl bg-[#12213a] text-white p-2.5 text-xs shadow-sm">
                <p className="text-orange-300 font-bold">आप</p>
                <p>जी हाँ, अभी विषय में PDF और फ़ोटो डाल रहा हूँ।</p>
              </div>
            </div>
          </div>

          {/* Theme Colors & Notice Banner */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              पूरी ऐप की थीम व रंग चुनें
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {THEME_PRESETS.map((preset) => {
                const selected = draft.themePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        themePreset: preset.id,
                        headerColor: preset.headerColor,
                        accentColor: preset.accentColor,
                      }))
                    }
                    style={selected ? { borderColor: preset.accentColor } : {}}
                    className={`min-h-[48px] rounded-xl border-2 px-3 py-2 flex items-center gap-2.5 text-xs font-bold ${
                      selected
                        ? 'border-slate-900 dark:border-white'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: preset.headerColor }}
                      className="h-6 w-6 rounded-lg flex items-center justify-center shrink-0"
                    >
                      <span
                        style={{ backgroundColor: preset.accentColor }}
                        className="h-2.5 w-2.5 rounded-full"
                      />
                    </span>
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                बटन / एक्सेंट रंग चुनें
              </label>
              <div className="flex flex-wrap gap-2.5">
                {ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, accentColor: swatch }))}
                    style={{ backgroundColor: swatch }}
                    className={`h-11 w-11 rounded-xl transition ${
                      draft.accentColor === swatch ? 'ring-4 ring-slate-400/60 scale-105' : ''
                    }`}
                    aria-label={swatch}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                सूचना बैनर (सभी छात्रों को दिखेगा)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={draft.noticeBanner}
                onChange={(e) => setDraft((p) => ({ ...p, noticeBanner: e.target.value }))}
                placeholder="परीक्षा, असाइनमेंट या कक्षा से जुड़ी महत्वपूर्ण सूचना लिखें (खाली छोड़ने पर बैनर छिप जाएगा)..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-sm"
              />
            </div>

            {settingsMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{settingsMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={savingSettings}
              onClick={handleSaveSettings}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[50px] rounded-2xl text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {savingSettings ? 'सेव हो रहा है...' : 'सभी बदलाव सेव करें'}
            </button>
          </div>

          {/* Change Group Key Section */}
          <form
            onSubmit={handleChangeKey}
            className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                ग्रुप की पासवर्ड बदलें
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                जरूरत पड़ने पर नया ग्रुप की पासवर्ड यहाँ से सेट करें (कम से कम 6 अक्षर या अंक)।
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showNewKey ? 'text' : 'password'}
                  value={newKeyInput}
                  onChange={(e) => setNewKeyInput(e.target.value)}
                  placeholder="नया ग्रुप की पासवर्ड दर्ज करें"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3.5 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center text-slate-500"
                >
                  {showNewKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(newKeyInput)}
                className="min-h-[46px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                title="कॉपी करें"
              >
                <Copy className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handlePasteTo(setNewKeyInput)}
                className="min-h-[46px] min-w-[44px] rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                title="पेस्ट करें"
              >
                <ClipboardPaste className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  सुझाई गई की (चुनने के लिए टैप करें):
                </span>
                <button
                  type="button"
                  onClick={() => setSuggestions(generateSuggestedKeys(10))}
                  style={{ color: accent }}
                  className="text-xs font-bold flex items-center gap-1"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>और सुझाव दिखाएं</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setNewKeyInput(s);
                      setShowNewKey(true);
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {keyError && <p className="text-xs font-medium text-red-500">{keyError}</p>}
            {keySuccess && <p className="text-xs font-medium text-emerald-500">{keySuccess}</p>}

            <button
              type="submit"
              disabled={busyKey}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[46px] rounded-xl text-sm font-bold text-white"
            >
              {busyKey ? 'सेव हो रहा है...' : 'नया पासवर्ड सेव करें'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: STUDENTS & REMOVED */}
      {adminTab === 'students' && (
        <div className="space-y-5">
          {adminError && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3 text-xs font-semibold text-red-600 dark:text-red-400">
              {adminError}
            </div>
          )}

          {/* Active Students */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="h-5 w-5" style={{ color: accent }} />
              <span>पंजीकृत छात्र ({students.length})</span>
            </h3>

            <div className="space-y-2.5">
              {students.map((s) => {
                const isSelf = s.uid === currentStudent.uid;
                return (
                  <div
                    key={s.uid}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {s.name} {isSelf ? '(आप)' : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        रोल: {s.rollNumber} · एनरोलमेंट: {s.enrollmentNumber} · फ़ोन: {s.phone}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{s.email}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditStudent(s)}
                        className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>संपादित करें</span>
                      </button>

                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleCallBlock(s)}
                            className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1 ${
                              s.isCallBlocked
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {s.isCallBlocked ? (
                              <>
                                <Phone className="h-3.5 w-3.5" />
                                <span>कॉल अनब्लॉक</span>
                              </>
                            ) : (
                              <>
                                <PhoneOff className="h-3.5 w-3.5" />
                                <span>कॉल ब्लॉक</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRemoveStudent(s)}
                            className="min-h-[40px] px-3 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center gap-1"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>ग्रुप से निकालें</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Removed List */}
          <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ग्रुप से निकाले गए छात्र (Removed · {removedList.length})
            </h3>

            {removedList.length === 0 ? (
              <p className="text-xs text-slate-500">कोई छात्र ग्रुप से निकाला नहीं गया है।</p>
            ) : (
              <div className="space-y-2.5">
                {removedList.map((rem) => (
                  <div
                    key={rem.uid}
                    className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/40 dark:bg-red-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{rem.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        रोल: {rem.rollNumber} · एनरोलमेंट: {rem.enrollmentNumber} · फ़ोन: {rem.phone}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {rem.email} · हटाने की तिथि: {formatHindiDateTime(rem.removedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreStudent(rem)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>पुनः जोड़ें (Restore)</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LOGIN ACTIVITY FEED */}
      {adminTab === 'activity' && (
        <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="h-5 w-5" style={{ color: accent }} />
            <span>लॉगिन व ऐप खोलने की गतिविधि</span>
          </h3>
          {activityLogs.length === 0 ? (
            <p className="text-xs text-slate-500">अभी कोई गतिविधि दर्ज नहीं है।</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activityLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {log.name} · रोल {log.rollNumber}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{log.email}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {log.action === 'login' ? 'साइन इन' : 'ऐप खोला'}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatHindiDateTime(log.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Student Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveStudentEdit}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                छात्र विवरण संपादित करें
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">पूरा नाम</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">रोल नंबर</label>
                <input
                  type="text"
                  required
                  value={editRoll}
                  onChange={(e) => setEditRoll(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">एनरोलमेंट नंबर</label>
                <input
                  type="text"
                  required
                  value={editEnroll}
                  onChange={(e) => setEditEnroll(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">फ़ोन नंबर</label>
              <input
                type="tel"
                required
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Google ईमेल</label>
              <input
                type="email"
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>

            {adminError && <p className="text-xs font-medium text-red-500">{adminError}</p>}

            <button
              type="submit"
              disabled={savingStudentEdit}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white"
            >
              {savingStudentEdit ? 'अपडेट हो रहा है...' : 'बदलाव सहेजें'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
