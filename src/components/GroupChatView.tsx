import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Phone,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { resolveBgStyle } from '../constants/themes';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { ChatMessage, PublicSettings, Student } from '../types';
import { formatFileSize, formatHindiTime, sanitizeSlugId } from '../utils/format';

interface GroupChatViewProps {
  student: Student;
  settings: PublicSettings;
  isAdminUnlocked: boolean;
  onStartGroupCall: (mode: 'audio' | 'video') => void;
}

export const GroupChatView: React.FC<GroupChatViewProps> = ({
  student,
  settings,
  isAdminUnlocked,
  onStartGroupCall,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const accent = settings.accentColor || '#f26a1b';
  const chatBgStyle = resolveBgStyle(settings.chatBg);

  useEffect(() => {
    const q = query(collection(db, 'messages'), orderBy('createdAt', 'asc'), limit(150));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'messages');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending) return;
    setError('');
    setSending(true);
    try {
      const id = sanitizeSlugId('msg');
      await setDoc(doc(db, 'messages', id), {
        text: clean,
        type: 'text',
        attachmentUrl: '',
        attachmentName: '',
        attachmentSize: 0,
        senderUid: student.uid,
        senderName: student.name,
        senderRoll: student.rollNumber,
        senderPhoto: student.photoUrl || '',
        createdAt: serverTimestamp(),
      });
      setText('');
    } catch (err) {
      setError('संदेश भेजने में त्रुटि हुई।');
      handleFirestoreError(err, OperationType.CREATE, 'messages');
    } finally {
      setSending(false);
    }
  };

  const handleSendAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setError('चैट फ़ाइल का आकार 50 MB से कम होना चाहिए।');
      return;
    }
    setError('');
    setSending(true);
    try {
      const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const storageRef = ref(storage, `chat/${student.uid}/${safeName}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      const msgType = file.type.startsWith('image/')
        ? 'photo'
        : file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        ? 'pdf'
        : 'file';

      const id = sanitizeSlugId('msg');
      await setDoc(doc(db, 'messages', id), {
        text: '',
        type: msgType,
        attachmentUrl: url,
        attachmentName: file.name,
        attachmentSize: file.size,
        senderUid: student.uid,
        senderName: student.name,
        senderRoll: student.rollNumber,
        senderPhoto: student.photoUrl || '',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error(err);
      setError('फ़ाइल भेजने में समस्या आई। कृपया Storage नियम जाँचें।');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (msg.senderUid !== student.uid && !isAdminUnlocked) return;
    try {
      await deleteDoc(doc(db, 'messages', msg.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `messages/${msg.id}`);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-11.5rem)] min-h-[460px] rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm">
      {/* Chat Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">सामान्य ग्रुप चैट</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            सभी छात्रों के लिए रीयल-टाइम चर्चा, फ़ोटो, फ़ाइल व ग्रुप कॉल
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={student.isCallBlocked}
            onClick={() => onStartGroupCall('audio')}
            className="min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-50"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>ग्रुप वॉइस कॉल</span>
          </button>
          <button
            type="button"
            disabled={student.isCallBlocked}
            onClick={() => onStartGroupCall('video')}
            style={{ backgroundColor: accent }}
            className="min-h-[40px] px-3 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-95 disabled:opacity-50"
          >
            <Video className="h-3.5 w-3.5" />
            <span>ग्रुप वीडियो कॉल</span>
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div
        style={chatBgStyle}
        className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-100/80 dark:bg-slate-950/70"
      >
        {loading ? (
          <div className="text-center py-10 text-sm text-slate-500">संदेश लोड हो रहे हैं...</div>
        ) : messages.length === 0 ? (
          <div className="mx-auto max-w-xs rounded-2xl bg-white/90 dark:bg-slate-900/90 p-5 text-center text-sm text-slate-600 dark:text-slate-300 shadow-sm">
            अभी कोई संदेश नहीं है। पहला संदेश भेजकर बातचीत शुरू करें!
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderUid === student.uid;
            const canDelete = isMine || isAdminUnlocked;
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {!isMine && (
                  <div className="h-8 w-8 rounded-full bg-slate-300 dark:bg-slate-700 overflow-hidden flex items-center justify-center shrink-0 text-xs font-bold text-slate-700 dark:text-slate-200">
                    {msg.senderPhoto ? (
                      <img
                        src={msg.senderPhoto}
                        alt={msg.senderName}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      msg.senderName.charAt(0).toUpperCase()
                    )}
                  </div>
                )}

                <div
                  className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                    isMine
                      ? 'bg-[#12213a] text-white rounded-br-sm'
                      : 'bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 rounded-bl-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span
                      style={isMine ? { color: '#fdba74' } : { color: accent }}
                      className="text-[11px] font-bold truncate"
                    >
                      {isMine ? 'आप' : msg.senderName} · रोल {msg.senderRoll}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg)}
                        className="text-slate-400 hover:text-red-400 p-0.5"
                        aria-label="संदेश हटाएं"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {msg.type === 'photo' && msg.attachmentUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewImg(msg.attachmentUrl)}
                      className="block mb-1.5 overflow-hidden rounded-xl"
                    >
                      <img
                        src={msg.attachmentUrl}
                        alt={msg.attachmentName || 'फ़ोटो'}
                        className="max-h-56 w-auto rounded-xl object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  )}

                  {(msg.type === 'pdf' || msg.type === 'file') && msg.attachmentUrl && (
                    <a
                      href={msg.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mb-1.5 flex items-center gap-2.5 rounded-xl p-2.5 ${
                        isMine ? 'bg-white/10' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      <FileText className="h-5 w-5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate">{msg.attachmentName}</p>
                        <p className="text-[10px] opacity-75">
                          {formatFileSize(msg.attachmentSize)}
                        </p>
                      </div>
                      <Download className="h-4 w-4 shrink-0" />
                    </a>
                  )}

                  {msg.text && (
                    <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                      {msg.text}
                    </p>
                  )}

                  <p className="mt-1 text-[10px] opacity-70 text-right tabular-nums">
                    {formatHindiTime(msg.createdAt)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="px-4 py-1.5 bg-red-500/10 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSendText}
        className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 flex items-center gap-2"
      >
        <label
          title="फ़ोटो भेजें"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
        >
          <ImageIcon className="h-5 w-5" />
          <input type="file" accept="image/*" onChange={handleSendAttachment} className="hidden" />
        </label>

        <label
          title="PDF, APK (.apk) या फ़ाइल भेजें"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
        >
          <Paperclip className="h-5 w-5" />
          <input type="file" onChange={handleSendAttachment} className="hidden" />
        </label>

        <input
          type="text"
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="संदेश लिखें..."
          className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
        />

        <button
          type="submit"
          disabled={sending || !text.trim()}
          style={{ backgroundColor: accent }}
          className="min-h-[44px] min-w-[44px] rounded-xl text-white flex items-center justify-center shadow-sm hover:opacity-95 disabled:opacity-50 shrink-0"
          aria-label="भेजें"
        >
          <Send className="h-5 w-5" />
        </button>
      </form>

      {previewImg && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-xl bg-white/15 text-white flex items-center justify-center"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={previewImg}
            alt="चैट फ़ोटो"
            className="max-h-full max-w-full rounded-xl object-contain"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </div>
  );
};
