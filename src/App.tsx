import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { CallOverlay } from './components/CallOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroupChatView } from './components/GroupChatView';
import { GroupKeyView } from './components/GroupKeyView';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProfileView } from './components/ProfileView';
import { RegistrationGate } from './components/RegistrationGate';
import { RemovedScreen } from './components/RemovedScreen';
import { StudentListView } from './components/StudentListView';
import { SubjectsView } from './components/SubjectsView';
import { DEFAULT_SETTINGS, resolveBgStyle } from './constants/themes';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import type { ActivityLog, AppTab, CallSession, PublicSettings, Student } from './types';
import { generateSalt, sha256SaltedBase64 } from './utils/crypto';
import { sanitizeSlugId } from './utils/format';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('me_notes_theme');
    return saved ? saved === 'dark' : true;
  });

  const [isRemoved, setIsRemoved] = useState(false);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [studentProfile, setStudentProfile] = useState<Student | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [isKeyConfigured, setIsKeyConfigured] = useState<boolean | null>(null);
  const [hasUnlockedSession, setHasUnlockedSession] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('subjects');
  const [menuOpen, setMenuOpen] = useState(false);

  // Toast for admin when another student opens/signs in
  const [activityToast, setActivityToast] = useState<string | null>(null);
  const [callErrorToast, setCallErrorToast] = useState<string | null>(null);
  const loggedActivityRef = useRef(false);
  const activityBootTimeRef = useRef<number>(Date.now());

  // WebRTC Calls
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const dismissedCallsRef = useRef<Set<string>>(new Set());

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('me_notes_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('me_notes_theme', 'light');
    }
  }, [isDark]);

  // Startup Firestore connectivity test
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setStudentProfile(null);
        setIsRemoved(false);
        setIsKeyConfigured(null);
        setHasUnlockedSession(false);
        setCheckingProfile(false);
        loggedActivityRef.current = false;
      }
    });
    return unsub;
  }, []);

  // Public settings listener (when signed in)
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = onSnapshot(
      doc(db, 'settings', 'public'),
      (snap) => {
        if (snap.exists()) {
          setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<PublicSettings>) });
        }
      },
      () => {}
    );
    return unsub;
  }, [authReady, user?.uid]);

  // Removed check + own student profile + Group Key status + active admin session
  useEffect(() => {
    if (!authReady || !user) return;
    setCheckingProfile(true);
    setIsKeyConfigured(null);

    const unsubKeyStatus = onSnapshot(
      doc(db, 'settings', 'keyStatus'),
      (snap) => {
        setIsKeyConfigured(snap.exists());
      },
      () => {
        setIsKeyConfigured(false);
      }
    );

    const unsubAdminUnlocked = onSnapshot(
      doc(db, 'admin_unlocked', user.uid),
      (snap) => {
        setHasUnlockedSession(snap.exists());
      },
      () => {
        setHasUnlockedSession(false);
      }
    );

    const unsubRemoved = onSnapshot(
      doc(db, 'removed', user.uid),
      (snap) => {
        setIsRemoved(snap.exists());
      },
      () => {}
    );

    const unsubStudent = onSnapshot(
      doc(db, 'students', user.uid),
      (snap) => {
        if (snap.exists()) {
          if (!snap.metadata.hasPendingWrites) {
            setStudentProfile(snap.data() as Student);
            setCheckingProfile(false);
          }
        } else {
          setStudentProfile(null);
          setCheckingProfile(false);
        }
      },
      (err) => {
        setCheckingProfile(false);
        handleFirestoreError(err, OperationType.GET, `students/${user.uid}`);
      }
    );

    return () => {
      unsubKeyStatus();
      unsubAdminUnlocked();
      unsubRemoved();
      unsubStudent();
    };
  }, [authReady, user?.uid]);

  const isAdminUnlocked = Boolean(isKeyConfigured) && hasUnlockedSession && !isRemoved;

  // Group Key Setup / Unlock / Lock handlers (enforced by Firestore Rules)
  const handleSetupGroupKey = async (rawKey: string) => {
    if (!user) throw new Error('कृपया पहले साइन इन करें।');
    const clean = rawKey.trim();
    if (clean.length < 6) {
      throw new Error('ग्रुप की कम से कम 6 अक्षर या अंक की होनी चाहिए।');
    }
    const salt = generateSalt();
    const hash = await sha256SaltedBase64(salt, clean);
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'groupKey'), {
      salt,
      hash,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    });
    batch.set(doc(db, 'settings', 'keyStatus'), {
      configured: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_sessions', user.uid), {
      uid: user.uid,
      keyProof: clean,
      unlockedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_unlocked', user.uid), {
      uid: user.uid,
      unlockedAt: serverTimestamp(),
    });
    await batch.commit();
  };

  const handleUnlockGroupKey = async (rawKey: string) => {
    if (!user) throw new Error('कृपया पहले साइन इन करें।');
    const clean = rawKey.trim();
    if (!clean) {
      throw new Error('कृपया ग्रुप की दर्ज करें।');
    }
    const batch = writeBatch(db);
    batch.set(doc(db, 'admin_sessions', user.uid), {
      uid: user.uid,
      keyProof: clean,
      unlockedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_unlocked', user.uid), {
      uid: user.uid,
      unlockedAt: serverTimestamp(),
    });
    await batch.commit();
  };

  const handleLockGroupKey = async () => {
    if (!user) return;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'admin_sessions', user.uid));
    batch.delete(doc(db, 'admin_unlocked', user.uid));
    await batch.commit();
  };

  // Log student login/open activity once profile is ready
  useEffect(() => {
    if (!studentProfile || isRemoved || loggedActivityRef.current) return;
    loggedActivityRef.current = true;
    const id = sanitizeSlugId('act');
    setDoc(doc(db, 'activity', id), {
      uid: studentProfile.uid,
      name: studentProfile.name,
      rollNumber: studentProfile.rollNumber,
      email: studentProfile.email,
      action: 'open',
      createdAt: serverTimestamp(),
    }).catch(() => {});
  }, [studentProfile?.uid, isRemoved]);

  // Live toast for unlocked admins when another student opens the app
  useEffect(() => {
    if (!isAdminUnlocked || !studentProfile) return;
    activityBootTimeRef.current = Date.now();
    const q = query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(5));
    const unsub = onSnapshot(
      q,
      (snap) => {
        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const data = change.doc.data() as ActivityLog;
          if (data.uid === studentProfile.uid) continue;
          const tsMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now();
          if (tsMs >= activityBootTimeRef.current - 5000) {
            setActivityToast(`${data.name} (रोल ${data.rollNumber}) ने अभी ऐप खोला है`);
            setTimeout(() => setActivityToast(null), 5000);
          }
        }
      },
      () => {}
    );
    return unsub;
  }, [isAdminUnlocked, studentProfile?.uid]);

  // Registered student directory listener
  useEffect(() => {
    if (!studentProfile || isRemoved) {
      setStudents([]);
      return;
    }
    const q = query(collection(db, 'students'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setStudents(snap.docs.map((d) => d.data() as Student));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    );
    return unsub;
  }, [studentProfile?.uid, isRemoved]);

  // Incoming WebRTC calls listener (targeted queries matching security rules)
  useEffect(() => {
    if (!studentProfile || isRemoved) return;

    let directCalls: CallSession[] = [];
    let groupCalls: CallSession[] = [];

    const recomputeIncoming = () => {
      const merged = [...directCalls, ...groupCalls];
      const found = merged.find(
        (c) =>
          (c.status === 'ringing' || (c.isGroup && c.status === 'active')) &&
          !dismissedCallsRef.current.has(c.id) &&
          c.callerUid !== studentProfile.uid &&
          (!activeCall || activeCall.id !== c.id) &&
          (c.calleeUid === studentProfile.uid ||
            (c.isGroup && !c.participantUids.includes(studentProfile.uid)))
      );
      setIncomingCall(found || null);
    };

    const directQ = query(
      collection(db, 'calls'),
      where('calleeUid', '==', studentProfile.uid),
      limit(20)
    );
    const groupQ = query(
      collection(db, 'calls'),
      where('isGroup', '==', true),
      limit(20)
    );

    const unsubDirect = onSnapshot(
      directQ,
      (snap) => {
        directCalls = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CallSession, 'id'>),
        }));
        recomputeIncoming();
      },
      () => {}
    );

    const unsubGroup = onSnapshot(
      groupQ,
      (snap) => {
        groupCalls = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CallSession, 'id'>),
        }));
        recomputeIncoming();
      },
      () => {}
    );

    return () => {
      unsubDirect();
      unsubGroup();
    };
  }, [studentProfile?.uid, isRemoved, activeCall?.id]);

  const startDirectCall = async (target: Student, mode: 'audio' | 'video') => {
    if (!studentProfile || studentProfile.isCallBlocked) return;
    const callId = sanitizeSlugId('call');
    const payload = {
      mode,
      isGroup: false,
      status: 'ringing' as const,
      callerUid: studentProfile.uid,
      callerName: studentProfile.name,
      callerPhoto: studentProfile.photoUrl || '',
      calleeUid: target.uid,
      calleeName: target.name,
      participantUids: [studentProfile.uid],
    };
    try {
      await setDoc(doc(db, 'calls', callId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveCall({ id: callId, ...payload });
    } catch (err) {
      setCallErrorToast('कॉल शुरू करने में समस्या आई। कृपया पुनः प्रयास करें।');
      setTimeout(() => setCallErrorToast(null), 4000);
      handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
    }
  };

  const startGroupCall = async (mode: 'audio' | 'video') => {
    if (!studentProfile || studentProfile.isCallBlocked) return;
    const callId = sanitizeSlugId('gcall');
    const payload = {
      mode,
      isGroup: true,
      status: 'ringing' as const,
      callerUid: studentProfile.uid,
      callerName: studentProfile.name,
      callerPhoto: studentProfile.photoUrl || '',
      calleeUid: '',
      calleeName: 'सभी छात्र',
      participantUids: [studentProfile.uid],
    };
    try {
      await setDoc(doc(db, 'calls', callId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveCall({ id: callId, ...payload });
    } catch (err) {
      setCallErrorToast('ग्रुप कॉल शुरू करने में समस्या आई। कृपया पुनः प्रयास करें।');
      setTimeout(() => setCallErrorToast(null), 4000);
      handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
    }
  };

  const handleAcceptIncoming = (call: CallSession) => {
    setIncomingCall(null);
    setActiveCall(call);
  };

  const handleDeclineIncoming = async (call: CallSession) => {
    dismissedCallsRef.current.add(call.id);
    setIncomingCall(null);
    if (!call.isGroup) {
      await updateDoc(doc(db, 'calls', call.id), {
        status: 'ended',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const appBgStyle = useMemo(() => resolveBgStyle(settings.appBg), [settings.appBg]);
  const accent = settings.accentColor || '#f26a1b';
  const headerColor = settings.headerColor || '#12213a';

  // ---------------- GATE STATES ----------------
  if (!authReady || (user && checkingProfile)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200">
        <div className="text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#12213a] flex items-center justify-center animate-pulse">
            <BrandLogo logoId={settings.logoId} accentColor={accent} size={28} />
          </div>
          <p className="text-sm font-semibold">ऐप लोड हो रहा है...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        settings={settings}
        isDark={isDark}
        onToggleDark={() => setIsDark((d) => !d)}
      />
    );
  }

  if (isRemoved) {
    return <RemovedScreen settings={settings} />;
  }

  if (!studentProfile) {
    return (
      <RegistrationGate
        user={user}
        settings={settings}
        onRegistered={() => {}}
      />
    );
  }

  const navigateTo = (tab: AppTab) => {
    setActiveTab(tab);
    setMenuOpen(false);
  };

  return (
    <div
      style={appBgStyle}
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* Top Header */}
      <header
        style={{ backgroundColor: headerColor }}
        className="sticky top-0 z-30 text-white shadow-md px-4 py-2.5 flex items-center justify-between gap-3 pt-safe"
      >
        <button
          type="button"
          onClick={() => navigateTo('subjects')}
          className="flex items-center gap-3 min-w-0 text-left"
        >
          <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <BrandLogo logoId={settings.logoId} accentColor={accent} size={22} />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold truncate leading-tight">{settings.appName}</h1>
            <p className="text-[11px] text-white/75 truncate leading-tight">{settings.subtitle}</p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
            aria-label="लाइट या डार्क मोड बदलें"
          >
            {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
            aria-label="मेन्यू खोलें"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Admin Live Toast */}
      {activityToast && (
        <div className="fixed top-16 right-4 left-4 sm:left-auto sm:w-80 z-40 rounded-2xl bg-slate-900 text-white border border-slate-700 px-4 py-3 shadow-xl flex items-center gap-2.5 text-xs font-semibold">
          <Bell style={{ color: accent }} className="h-4 w-4 shrink-0" />
          <span className="flex-1">{activityToast}</span>
          <button type="button" onClick={() => setActivityToast(null)} className="text-slate-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Call Error Toast */}
      {callErrorToast && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-80 z-40 rounded-2xl bg-red-600 text-white px-4 py-3 shadow-xl flex items-center gap-2.5 text-xs font-semibold">
          <span className="flex-1">{callErrorToast}</span>
          <button type="button" onClick={() => setCallErrorToast(null)} className="text-white/80">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-4 pb-24">
        {activeTab === 'subjects' && (
          <SubjectsView
            student={studentProfile}
            settings={settings}
            isAdminUnlocked={isAdminUnlocked}
            onOpenGroupKey={() => navigateTo('groupKey')}
          />
        )}

        {activeTab === 'chat' && (
          <GroupChatView
            student={studentProfile}
            settings={settings}
            isAdminUnlocked={isAdminUnlocked}
            onStartGroupCall={startGroupCall}
          />
        )}

        {activeTab === 'students' && (
          <StudentListView
            currentStudent={studentProfile}
            students={students}
            settings={settings}
            onStartDirectCall={startDirectCall}
            onStartGroupCall={startGroupCall}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            student={studentProfile}
            settings={settings}
            isKeyConfigured={isKeyConfigured}
            isAdminUnlocked={isAdminUnlocked}
            onSetupGroupKey={handleSetupGroupKey}
            onUnlockGroupKey={handleUnlockGroupKey}
            onLockGroupKey={handleLockGroupKey}
            onOpenGroupKey={() => navigateTo('groupKey')}
          />
        )}

        {activeTab === 'groupKey' && (
          <GroupKeyView
            currentStudent={studentProfile}
            isKeyConfigured={isKeyConfigured}
            isAdminUnlocked={isAdminUnlocked}
            onSetupGroupKey={handleSetupGroupKey}
            onUnlockGroupKey={handleUnlockGroupKey}
            onLockGroupKey={handleLockGroupKey}
            settings={settings}
            students={students}
          />
        )}
      </main>

      {/* Bottom Tab Bar (Thumb Zone) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe">
        <div className="max-w-3xl mx-auto grid grid-cols-4 h-16">
          {(
            [
              { id: 'subjects', label: 'विषय', icon: BookOpen },
              { id: 'chat', label: 'चैट व कॉल', icon: MessageSquare },
              { id: 'students', label: 'छात्र', icon: Users },
              { id: 'profile', label: 'प्रोफ़ाइल', icon: UserIcon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                style={active ? { color: accent } : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
                  active ? 'font-bold' : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] tracking-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Hamburger Menu Drawer (Top Right) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-80 max-w-[85vw] h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-2xl flex flex-col">
            <div
              style={{ backgroundColor: headerColor }}
              className="px-5 py-4 text-white flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo logoId={settings.logoId} accentColor={accent} size={24} />
                <span className="text-base font-bold truncate">{settings.appName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center hover:bg-white/10"
                aria-label="मेन्यू बंद करें"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 p-3 space-y-1.5 overflow-y-auto">
              {(
                [
                  { id: 'subjects', label: 'विषय और नोट्स', icon: BookOpen },
                  { id: 'students', label: 'छात्र सूची', icon: Users },
                  { id: 'chat', label: 'ग्रुप चैट व कॉल', icon: MessageSquare },
                  { id: 'profile', label: 'मेरी प्रोफ़ाइल', icon: UserIcon },
                  { id: 'groupKey', label: 'ग्रुप की', icon: KeyRound },
                ] as const
              ).map((entry) => {
                const Icon = entry.icon;
                const active = activeTab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => navigateTo(entry.id)}
                    style={
                      active
                        ? { backgroundColor: `${accent}18`, color: accent }
                        : undefined
                    }
                    className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold transition ${
                      active ? '' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{entry.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={async () => {
                  setMenuOpen(false);
                  if (Capacitor.isNativePlatform()) {
                    await SocialLogin.logout({ provider: 'google' }).catch(() => {});
                  }
                  await signOut(auth);
                }}
                className="w-full min-h-[48px] px-4 rounded-2xl text-sm font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-3"
              >
                <LogOut className="h-5 w-5 shrink-0" />
                <span>साइन आउट</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WebRTC Calls Overlay */}
      <CallOverlay
        currentStudent={studentProfile}
        activeCall={activeCall}
        incomingCall={incomingCall}
        onAcceptIncoming={handleAcceptIncoming}
        onDeclineIncoming={handleDeclineIncoming}
        onCallEnded={() => setActiveCall(null)}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
