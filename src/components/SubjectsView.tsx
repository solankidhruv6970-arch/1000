import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  updateDoc,
  setDoc,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Edit3,
  ExternalLink,
  FileArchive,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Megaphone,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { PublicSettings, Student, Subject, SubjectFile, SubjectFileType } from '../types';
import {
  formatFileSize,
  formatHindiDateTime,
  isValidHttpsUrl,
  sanitizeSlugId,
} from '../utils/format';

interface SubjectsViewProps {
  student: Student;
  settings: PublicSettings;
  isAdminUnlocked: boolean;
  onOpenGroupKey: () => void;
}

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  student,
  settings,
  isAdminUnlocked,
  onOpenGroupKey,
}) => {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allFiles, setAllFiles] = useState<SubjectFile[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [subjectFiles, setSubjectFiles] = useState<SubjectFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');

  // Admin Subject Modals
  const [showCreateSubject, setShowCreateSubject] = useState(false);
  const [newSubjectTitle, setNewSubjectTitle] = useState('');
  const [renamingSubject, setRenamingSubject] = useState<Subject | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [confirmDeleteSubject, setConfirmDeleteSubject] = useState<Subject | null>(null);
  const [subjectActionLoading, setSubjectActionLoading] = useState(false);

  // Add Content Modal
  const [showAddContent, setShowAddContent] = useState(false);
  const [addMode, setAddMode] = useState<'file' | 'link'>('file');
  const [contentTitle, setContentTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // Preview Lightbox / PDF Viewer
  const [previewPhoto, setPreviewPhoto] = useState<SubjectFile | null>(null);
  const [previewPdf, setPreviewPdf] = useState<SubjectFile | null>(null);
  const [actionError, setActionError] = useState('');

  // Realtime subjects listener
  useEffect(() => {
    const q = query(collection(db, 'subjects'), orderBy('createdAt', 'asc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Subject, 'id'>),
        }));
        setSubjects(list);
        setLoadingSubjects(false);
      },
      (err) => {
        setLoadingSubjects(false);
        handleFirestoreError(err, OperationType.LIST, 'subjects');
      }
    );
    return unsub;
  }, []);

  // Realtime collectionGroup files listener for global search
  useEffect(() => {
    const q = query(collectionGroup(db, 'files'), limit(300));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubjectFile, 'id'>),
        }));
        setAllFiles(list);
      },
      (err) => {
        console.error('Search files listener error:', err);
      }
    );
    return unsub;
  }, []);

  // Realtime files listener for currently opened subject
  useEffect(() => {
    if (!selectedSubjectId) {
      setSubjectFiles([]);
      return;
    }
    setLoadingFiles(true);
    const path = `subjects/${selectedSubjectId}/files`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SubjectFile, 'id'>),
        }));
        setSubjectFiles(list);
        setLoadingFiles(false);
      },
      (err) => {
        setLoadingFiles(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [selectedSubjectId]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) || null,
    [subjects, selectedSubjectId]
  );

  // Search matching chapters AND files underneath
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const filesBySubject = new Map<string, SubjectFile[]>();
    for (const f of allFiles) {
      const hay = `${f.title} ${f.fileName} ${f.uploaderName}`.toLowerCase();
      if (hay.includes(q)) {
        const arr = filesBySubject.get(f.subjectId) || [];
        arr.push(f);
        filesBySubject.set(f.subjectId, arr);
      }
    }

    return subjects
      .filter((s) => s.title.toLowerCase().includes(q) || filesBySubject.has(s.id))
      .map((s) => ({
        subject: s,
        matchedFiles: filesBySubject.get(s.id) || [],
      }));
  }, [searchQuery, subjects, allFiles]);

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newSubjectTitle.trim();
    if (!title) return;
    setSubjectActionLoading(true);
    setActionError('');
    try {
      const id = sanitizeSlugId('sub');
      await setDoc(doc(db, 'subjects', id), {
        title,
        fileCount: 0,
        createdBy: student.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewSubjectTitle('');
      setShowCreateSubject(false);
    } catch (err) {
      setActionError('विषय बनाने में त्रुटि हुई। सुनिश्चित करें कि आप एडमिन हैं।');
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    } finally {
      setSubjectActionLoading(false);
    }
  };

  const handleRenameSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingSubject || !renameTitle.trim()) return;
    setSubjectActionLoading(true);
    try {
      await updateDoc(doc(db, 'subjects', renamingSubject.id), {
        title: renameTitle.trim(),
        updatedAt: serverTimestamp(),
      });
      setRenamingSubject(null);
      setRenameTitle('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `subjects/${renamingSubject.id}`);
    } finally {
      setSubjectActionLoading(false);
    }
  };

  const handleDeleteSubject = async () => {
    if (!confirmDeleteSubject) return;
    setSubjectActionLoading(true);
    try {
      const filesSnap = await getDocs(collection(db, `subjects/${confirmDeleteSubject.id}/files`));
      const batch = writeBatch(db);
      for (const fDoc of filesSnap.docs) {
        const data = fDoc.data() as SubjectFile;
        if (data.storagePath) {
          deleteObject(ref(storage, data.storagePath)).catch(() => {});
        }
        batch.delete(fDoc.ref);
      }
      batch.delete(doc(db, 'subjects', confirmDeleteSubject.id));
      await batch.commit();
      if (selectedSubjectId === confirmDeleteSubject.id) {
        setSelectedSubjectId(null);
      }
      setConfirmDeleteSubject(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${confirmDeleteSubject.id}`);
    } finally {
      setSubjectActionLoading(false);
    }
  };

  const detectFileType = (file: File): SubjectFileType => {
    if (file.type.startsWith('image/')) return 'photo';
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf';
    return 'file';
  };

  const handleAddContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setUploadError('');

    if (addMode === 'link') {
      const cleanUrl = linkUrl.trim();
      const title = contentTitle.trim();
      if (!title) {
        setUploadError('कृपया लिंक का शीर्षक लिखें।');
        return;
      }
      if (!isValidHttpsUrl(cleanUrl)) {
        setUploadError('केवल सुरक्षित https:// से शुरू होने वाले वेब लिंक ही मान्य हैं।');
        return;
      }

      setUploading(true);
      try {
        const fileId = sanitizeSlugId('file');
        const batch = writeBatch(db);
        batch.set(doc(db, `subjects/${selectedSubject.id}/files`, fileId), {
          subjectId: selectedSubject.id,
          title,
          type: 'link',
          url: cleanUrl,
          storagePath: '',
          fileName: cleanUrl,
          fileSize: 0,
          mimeType: 'text/uri-list',
          uploaderUid: student.uid,
          uploaderName: student.name,
          uploaderRoll: student.rollNumber,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'subjects', selectedSubject.id), {
          fileCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setShowAddContent(false);
        setContentTitle('');
        setLinkUrl('https://');
      } catch (err) {
        setUploadError('वेब लिंक सेव करने में त्रुटि हुई।');
        console.error(err);
      } finally {
        setUploading(false);
      }
      return;
    }

    // File upload mode
    if (!selectedFile) {
      setUploadError('कृपया अपलोड करने के लिए फ़ोटो, PDF या फ़ाइल चुनें।');
      return;
    }
    if (selectedFile.size > 100 * 1024 * 1024) {
      setUploadError('फ़ाइल का आकार 100 MB से अधिक नहीं हो सकता।');
      return;
    }

    const title = (contentTitle.trim() || selectedFile.name).slice(0, 160);
    const fType = detectFileType(selectedFile);
    const safeName = `${Date.now()}_${selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const storagePath = `subjects/${selectedSubject.id}/${student.uid}/${safeName}`.slice(0, 500);

    setUploading(true);
    setUploadProgress(0);
    try {
      const storageRef = ref(storage, storagePath);
      const uploadTask = uploadBytesResumable(storageRef, selectedFile);

      const downloadUrl = await new Promise<string>((resolve, reject) => {
        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            setUploadProgress(pct);
          },
          (error) => reject(error),
          async () => {
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve(url);
          }
        );
      });

      const fileId = sanitizeSlugId('file');
      const batch = writeBatch(db);
      batch.set(doc(db, `subjects/${selectedSubject.id}/files`, fileId), {
        subjectId: selectedSubject.id,
        title,
        type: fType,
        url: downloadUrl,
        storagePath,
        fileName: selectedFile.name.slice(0, 250),
        fileSize: selectedFile.size,
        mimeType: (selectedFile.type || 'application/octet-stream').slice(0, 120),
        uploaderUid: student.uid,
        uploaderName: student.name,
        uploaderRoll: student.rollNumber,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'subjects', selectedSubject.id), {
        fileCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setShowAddContent(false);
      setSelectedFile(null);
      setContentTitle('');
      setUploadProgress(0);
    } catch (err) {
      console.error('File upload error:', err);
      setUploadError('फ़ाइल अपलोड करने में समस्या आई। कृपया Firebase Storage नियम और इंटरनेट जाँचें।');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (file: SubjectFile) => {
    if (file.uploaderUid !== student.uid && !isAdminUnlocked) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, `subjects/${file.subjectId}/files`, file.id));
      batch.update(doc(db, 'subjects', file.subjectId), {
        fileCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      if (file.storagePath) {
        deleteObject(ref(storage, file.storagePath)).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${file.subjectId}/files/${file.id}`);
    }
  };

  const openFileItem = (file: SubjectFile) => {
    if (file.type === 'photo') {
      setPreviewPhoto(file);
    } else if (file.type === 'pdf') {
      setPreviewPdf(file);
    } else {
      window.open(file.url, '_blank', 'noopener,noreferrer');
    }
  };

  const accent = settings.accentColor || '#f26a1b';

  // ---------------- SUBJECT DETAIL VIEW ----------------
  if (selectedSubject) {
    const photos = subjectFiles.filter((f) => f.type === 'photo');
    const otherDocs = subjectFiles.filter((f) => f.type !== 'photo');

    return (
      <div className="space-y-4">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedSubjectId(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 shadow-sm hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="वापस जाएं"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                {selectedSubject.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {subjectFiles.length} सामग्री उपलब्ध
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdminUnlocked && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingSubject(selectedSubject);
                    setRenameTitle(selectedSubject.title);
                  }}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                  title="नाम बदलें"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSubject(selectedSubject)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400"
                  title="विषय हटाएं"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setUploadError('');
                setShowAddContent(true);
              }}
              style={{ backgroundColor: accent }}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>नोट्स / फ़ाइल / लिंक जोड़ें</span>
            </button>
          </div>
        </div>

        {/* Loading / Empty */}
        {loadingFiles ? (
          <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            सामग्री लोड हो रही है...
          </div>
        ) : subjectFiles.length === 0 ? (
          <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-10 text-center">
            <BookOpen className="h-10 w-10 mx-auto text-slate-400 mb-3" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              इस विषय में अभी कोई सामग्री नहीं है
            </h3>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              ऊपर दिए गए बटन से फ़ोटो, PDF, फ़ाइल या HTTPS वेब लिंक जोड़ें।
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Photos Grid */}
            {photos.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  फ़ोटो ({photos.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {photos.map((photo) => {
                    const canDelete = photo.uploaderUid === student.uid || isAdminUnlocked;
                    return (
                      <div
                        key={photo.id}
                        className="group relative rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => openFileItem(photo)}
                          className="block w-full text-left"
                        >
                          <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <img
                              src={photo.url}
                              alt={photo.title}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          <div className="p-2.5">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {photo.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {photo.uploaderName} · रोल {photo.uploaderRoll}
                            </p>
                          </div>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(photo)}
                            className="absolute top-2 right-2 h-9 w-9 rounded-xl bg-black/60 text-white flex items-center justify-center hover:bg-red-600 transition"
                            aria-label="फ़ोटो हटाएं"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* PDFs, Files, Links */}
            {otherDocs.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  PDF, फ़ाइलें व लिंक ({otherDocs.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {otherDocs.map((item) => {
                    const canDelete = item.uploaderUid === student.uid || isAdminUnlocked;
                    const isApk = item.fileName.toLowerCase().endsWith('.apk');
                    const typeLabel =
                      item.type === 'pdf'
                        ? 'PDF दस्तावेज़'
                        : item.type === 'link'
                        ? 'वेब लिंक'
                        : isApk
                        ? 'Android APK (.apk)'
                        : 'फ़ाइल';

                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => openFileItem(item)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <div
                            style={{ backgroundColor: `${accent}20`, color: accent }}
                            className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0"
                          >
                            {item.type === 'pdf' ? (
                              <FileText className="h-6 w-6" />
                            ) : item.type === 'link' ? (
                              <Link2 className="h-6 w-6" />
                            ) : (
                              <FileArchive className="h-6 w-6" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {typeLabel}
                              {item.fileSize > 0 ? ` · ${formatFileSize(item.fileSize)}` : ''}
                            </p>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {item.title}
                            </h4>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                              {item.uploaderName} · रोल {item.uploaderRoll} ·{' '}
                              {formatHindiDateTime(item.createdAt)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
                            aria-label="खोलें या डाउनलोड करें"
                          >
                            {item.type === 'link' ? (
                              <ExternalLink className="h-4 w-4" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </a>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteFile(item)}
                              className="min-h-[44px] min-w-[44px] rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/20"
                              aria-label="हटाएं"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Add Content Modal */}
        {showAddContent && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
            <form
              onSubmit={handleAddContent}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                  {selectedSubject.title} में जोड़ें
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddContent(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setAddMode('file')}
                  className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                    addMode === 'file'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  फ़ोटो / PDF / APK / फ़ाइल
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('link')}
                  className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                    addMode === 'link'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  वेब लिंक (HTTPS)
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  शीर्षक / नाम
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={contentTitle}
                  onChange={(e) => setContentTitle(e.target.value)}
                  placeholder="उदा. अध्याय 2 नोट्स या थर्मोडायनामिक्स PDF"
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
                />
              </div>

              {addMode === 'file' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    फ़ोटो, PDF, APK (.apk) या कोई भी फ़ाइल चुनें (अधिकतम 100 MB)
                  </label>
                  <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-6 cursor-pointer hover:border-[#f26a1b] transition">
                    <UploadCloud className="h-7 w-7 text-slate-400" />
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 text-center">
                      {selectedFile
                        ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                        : 'फ़ोटो, PDF, APK (.apk) या अन्य फ़ाइल चुनने के लिए टैप करें'}
                    </span>
                    <input
                      type="file"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setSelectedFile(f);
                        if (f && !contentTitle.trim()) {
                          setContentTitle(f.name.replace(/\.[^/.]+$/, ''));
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                  {uploading && (
                    <div className="mt-3 space-y-1">
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          style={{ width: `${uploadProgress}%`, backgroundColor: accent }}
                          className="h-full transition-all"
                        />
                      </div>
                      <p className="text-xs text-right text-slate-500 tabular-nums">
                        {uploadProgress}% अपलोड हो रहा है...
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    वेब लिंक (केवल https://)
                  </label>
                  <input
                    type="url"
                    required
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://example.com/notes"
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
                  />
                </div>
              )}

              {uploadError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{uploadError}</p>
              )}

              <button
                type="submit"
                disabled={uploading}
                style={{ backgroundColor: accent }}
                className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
              >
                {uploading ? 'सहेजा जा रहा है...' : 'सहेजें'}
              </button>
            </form>
          </div>
        )}

        {/* Photo Lightbox */}
        {previewPhoto && (
          <div className="fixed inset-0 z-50 bg-black/90 flex flex-col">
            <div className="flex items-center justify-between p-4 text-white">
              <div className="min-w-0">
                <h4 className="text-sm font-bold truncate">{previewPhoto.title}</h4>
                <p className="text-xs text-white/70 truncate">
                  {previewPhoto.uploaderName} · रोल {previewPhoto.uploaderRoll}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewPhoto.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 flex items-center justify-center"
                >
                  <Download className="h-5 w-5" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 flex items-center justify-center"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 flex items-center justify-center p-4 overflow-auto">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-full max-w-full rounded-xl object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        )}

        {/* PDF Preview Modal */}
        {previewPdf && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
            <div className="w-full max-w-4xl h-[85vh] rounded-3xl bg-white dark:bg-slate-900 flex flex-col overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {previewPdf.title}
                  </h4>
                  <p className="text-xs text-slate-500 truncate">{previewPdf.fileName}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={previewPdf.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ backgroundColor: accent }}
                    className="min-h-[40px] px-3.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>नए टैब में खोलें</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewPdf(null)}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <iframe
                src={previewPdf.url}
                title={previewPdf.title}
                className="flex-1 w-full bg-slate-100 dark:bg-slate-950"
              />
            </div>
          </div>
        )}

        {/* Rename Subject Modal */}
        {renamingSubject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
              onSubmit={handleRenameSubject}
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                विषय का नाम बदलें
              </h3>
              <input
                type="text"
                required
                maxLength={120}
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingSubject(null)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={subjectActionLoading}
                  style={{ backgroundColor: accent }}
                  className="flex-1 min-h-[44px] rounded-xl text-sm font-bold text-white"
                >
                  सहेजें
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Delete Subject Confirm */}
        {confirmDeleteSubject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                क्या आप यह विषय हटाना चाहते हैं?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                <strong>{confirmDeleteSubject.title}</strong> को हटाने पर इसके अंदर की सभी फ़ाइलें और नोट्स भी स्थायी रूप से हट जाएंगे।
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSubject(null)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  रद्द करें
                </button>
                <button
                  type="button"
                  disabled={subjectActionLoading}
                  onClick={handleDeleteSubject}
                  className="flex-1 min-h-[44px] rounded-xl bg-red-600 text-sm font-bold text-white"
                >
                  {subjectActionLoading ? 'हटाया जा रहा है...' : 'हाँ, हटाएं'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- SUBJECTS HOME VIEW ----------------
  return (
    <div className="space-y-4">
      {/* Notice Banner */}
      {settings.noticeBanner && (
        <div
          style={{ borderColor: `${accent}60`, backgroundColor: `${accent}14` }}
          className="rounded-2xl border px-4 py-3 flex items-start gap-3"
        >
          <Megaphone style={{ color: accent }} className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: accent }}>
              महत्वपूर्ण सूचना
            </p>
            <p className="mt-0.5 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
              {settings.noticeBanner}
            </p>
          </div>
        </div>
      )}

      {/* Header & Admin CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            विषय और नोट्स
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            विषय चुनकर फ़ोटो, PDF, फ़ाइलें या वेब लिंक देखें और साझा करें
          </p>
        </div>

        {isAdminUnlocked ? (
          <button
            type="button"
            onClick={() => setShowCreateSubject(true)}
            style={{ backgroundColor: accent }}
            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-4 w-4" />
            <span>नया विषय जोड़ें</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenGroupKey}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <KeyRound style={{ color: accent }} className="h-4 w-4 shrink-0" />
            <span>नया विषय केवल ग्रुप की से जुड़ता है</span>
          </button>
        )}
      </div>

      {/* Search Box */}
      <div className="relative">
        <Search className="h-5 w-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="अध्याय या फ़ाइल का नाम खोजें..."
          className="w-full min-h-[48px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 pl-11 pr-4 text-sm text-slate-900 dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
        />
      </div>

      {actionError && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">{actionError}</p>
      )}

      {/* Content */}
      {loadingSubjects ? (
        <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 p-8 text-center text-sm text-slate-500">
          विषय लोड हो रहे हैं...
        </div>
      ) : searchResults ? (
        searchResults.length === 0 ? (
          <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              "{searchQuery}" से मिलता कोई विषय या फ़ाइल नहीं मिली।
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {searchResults.map(({ subject, matchedFiles }) => (
              <div
                key={subject.id}
                className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3"
              >
                <button
                  type="button"
                  onClick={() => setSelectedSubjectId(subject.id)}
                  className="w-full flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      style={{ backgroundColor: accent }}
                      className="h-11 w-11 rounded-xl text-white flex items-center justify-center shrink-0"
                    >
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                        {subject.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {subject.fileCount || 0} फ़ाइलें
                      </p>
                    </div>
                  </div>
                </button>

                {matchedFiles.length > 0 && (
                  <div className="pl-4 border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1.5">
                    {matchedFiles.map((mf) => (
                      <button
                        key={mf.id}
                        type="button"
                        onClick={() => openFileItem(mf)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left"
                      >
                        {mf.type === 'photo' ? (
                          <ImageIcon className="h-4 w-4 shrink-0 text-slate-500" />
                        ) : mf.type === 'link' ? (
                          <Link2 className="h-4 w-4 shrink-0 text-slate-500" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate flex-1">
                          {mf.title}
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {mf.uploaderName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : subjects.length === 0 ? (
        <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-10 text-center">
          <BookOpen className="h-10 w-10 mx-auto text-slate-400 mb-3" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            अभी कोई विषय नहीं जोड़ा गया है
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            एडमिन ग्रुप की अनलॉक करके पहला विषय जोड़ सकते हैं।
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {subjects.map((subject) => (
            <div
              key={subject.id}
              className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-4 shadow-sm hover:shadow-md transition flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => setSelectedSubjectId(subject.id)}
                className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
              >
                <div
                  style={{ backgroundColor: accent }}
                  className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm"
                >
                  <BookOpen className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    {subject.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {subject.fileCount || 0} फ़ाइलें
                  </p>
                </div>
              </button>

              {isAdminUnlocked && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingSubject(subject);
                      setRenameTitle(subject.title);
                    }}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                    aria-label="नाम बदलें"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSubject(subject)}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-red-500 hover:bg-red-500/10 flex items-center justify-center"
                    aria-label="विषय हटाएं"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Subject Modal */}
      {showCreateSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateSubject}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">नया विषय जोड़ें</h3>
              <button
                type="button"
                onClick={() => setShowCreateSubject(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={120}
              value={newSubjectTitle}
              onChange={(e) => setNewSubjectTitle(e.target.value)}
              placeholder="उदा. थर्मोडायनामिक्स, फ्लूइड मैकेनिक्स"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
            />
            <button
              type="submit"
              disabled={subjectActionLoading}
              style={{ backgroundColor: accent }}
              className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-md"
            >
              {subjectActionLoading ? 'बन रहा है...' : 'विषय बनाएं'}
            </button>
          </form>
        </div>
      )}

      {/* Rename Subject Modal (home) */}
      {renamingSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleRenameSubject}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">विषय का नाम बदलें</h3>
            <input
              type="text"
              required
              maxLength={120}
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRenamingSubject(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                रद्द करें
              </button>
              <button
                type="submit"
                disabled={subjectActionLoading}
                style={{ backgroundColor: accent }}
                className="flex-1 min-h-[44px] rounded-xl text-sm font-bold text-white"
              >
                सहेजें
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Subject Confirm (home) */}
      {confirmDeleteSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              क्या आप यह विषय हटाना चाहते हैं?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              <strong>{confirmDeleteSubject.title}</strong> को हटाने पर इसकी सभी फ़ाइलें भी हट जाएंगी।
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSubject(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                रद्द करें
              </button>
              <button
                type="button"
                disabled={subjectActionLoading}
                onClick={handleDeleteSubject}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 text-sm font-bold text-white"
              >
                {subjectActionLoading ? 'हटाया जा रहा है...' : 'हाँ, हटाएं'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
