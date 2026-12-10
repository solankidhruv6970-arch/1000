import React, { useMemo, useState } from 'react';
import { Phone, Search, ShieldOff, Users, Video } from 'lucide-react';
import type { PublicSettings, Student } from '../types';
import { compareRollNumbers } from '../utils/format';

interface StudentListViewProps {
  currentStudent: Student;
  students: Student[];
  settings: PublicSettings;
  onStartDirectCall: (target: Student, mode: 'audio' | 'video') => void;
  onStartGroupCall: (mode: 'audio' | 'video') => void;
}

export const StudentListView: React.FC<StudentListViewProps> = ({
  currentStudent,
  students,
  settings,
  onStartDirectCall,
  onStartGroupCall,
}) => {
  const [search, setSearch] = useState('');
  const accent = settings.accentColor || '#f26a1b';

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...students].sort((a, b) => compareRollNumbers(a.rollNumber, b.rollNumber));
    if (!q) return sorted;
    return sorted.filter((s) =>
      `${s.name} ${s.rollNumber} ${s.enrollmentNumber} ${s.phone} ${s.email}`
        .toLowerCase()
        .includes(q)
    );
  }, [students, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">छात्र सूची</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
            रोल नंबर के अनुसार क्रमबद्ध · कुल {students.length} छात्र
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={currentStudent.isCallBlocked}
            onClick={() => onStartGroupCall('audio')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Phone className="h-4 w-4" />
            <span>ग्रुप वॉइस कॉल</span>
          </button>
          <button
            type="button"
            disabled={currentStudent.isCallBlocked}
            style={{ backgroundColor: accent }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl text-white text-xs font-bold shadow-sm hover:opacity-95 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
            onClick={() => onStartGroupCall('video')}
          >
            <Video className="h-4 w-4" />
            <span>ग्रुप वीडियो कॉल</span>
          </button>
        </div>
      </div>

      {currentStudent.isCallBlocked && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
          <ShieldOff className="h-4 w-4 shrink-0" />
          <span>एडमिन द्वारा आपके कॉल शुरू करने पर रोक लगाई गई है।</span>
        </div>
      )}

      <div className="relative">
        <Search className="h-5 w-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="नाम, रोल नंबर, एनरोलमेंट या फ़ोन से खोजें..."
          className="w-full min-h-[48px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 pl-11 pr-4 text-sm text-slate-900 dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-[#f26a1b]"
        />
      </div>

      {sortedAndFiltered.length === 0 ? (
        <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Users className="h-10 w-10 mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            कोई छात्र नहीं मिला।
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {sortedAndFiltered.map((s) => {
            const isSelf = s.uid === currentStudent.uid;
            return (
              <div
                key={s.uid}
                className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="h-14 w-14 rounded-2xl bg-slate-200 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                    {s.photoUrl ? (
                      <img
                        src={s.photoUrl}
                        alt={s.name}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="text-lg font-bold text-slate-600 dark:text-slate-300">
                        {s.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {s.name} {isSelf ? '(आप)' : ''}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      रोल: {s.rollNumber} · एनरोलमेंट: {s.enrollmentNumber}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {s.email}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {s.phone}
                    </p>
                  </div>
                </div>

                {!isSelf && (
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={currentStudent.isCallBlocked}
                      onClick={() => onStartDirectCall(s, 'audio')}
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center hover:bg-emerald-500/25 disabled:opacity-40"
                      title="वॉइस कॉल करें"
                      aria-label={`${s.name} को वॉइस कॉल करें`}
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={currentStudent.isCallBlocked}
                      onClick={() => onStartDirectCall(s, 'video')}
                      style={{ backgroundColor: `${accent}20`, color: accent }}
                      className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center hover:opacity-80 disabled:opacity-40"
                      title="वीडियो कॉल करें"
                      aria-label={`${s.name} को वीडियो कॉल करें`}
                    >
                      <Video className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
