import type { Timestamp } from 'firebase/firestore';

export type AppTab = 'subjects' | 'chat' | 'students' | 'profile' | 'groupKey';

export interface Student {
  uid: string;
  name: string;
  rollNumber: string;
  enrollmentNumber: string;
  phone: string;
  email: string;
  photoUrl: string;
  isCallBlocked: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Subject {
  id: string;
  title: string;
  fileCount: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type SubjectFileType = 'photo' | 'pdf' | 'file' | 'link';

export interface SubjectFile {
  id: string;
  subjectId: string;
  title: string;
  type: SubjectFileType;
  url: string;
  storagePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploaderUid: string;
  uploaderName: string;
  uploaderRoll: string;
  createdAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  text: string;
  type: 'text' | 'photo' | 'pdf' | 'file';
  attachmentUrl: string;
  attachmentName: string;
  attachmentSize: number;
  senderUid: string;
  senderName: string;
  senderRoll: string;
  senderPhoto: string;
  createdAt?: Timestamp | null;
}

export interface CallSession {
  id: string;
  mode: 'audio' | 'video';
  isGroup: boolean;
  status: 'ringing' | 'active' | 'ended';
  callerUid: string;
  callerName: string;
  callerPhoto: string;
  calleeUid: string;
  calleeName: string;
  participantUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CallParticipant {
  uid: string;
  name: string;
  photo: string;
  audioMuted: boolean;
  videoOff: boolean;
  joinedAt?: Timestamp | null;
}

export interface CallSignal {
  id: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
  createdAt?: Timestamp | null;
}

export interface PublicSettings {
  appName: string;
  subtitle: string;
  logoId: string;
  themePreset: string;
  headerColor: string;
  accentColor: string;
  appBg: string;
  chatBg: string;
  noticeBanner: string;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export interface ActivityLog {
  id: string;
  uid: string;
  name: string;
  rollNumber: string;
  email: string;
  action: 'login' | 'open';
  createdAt?: Timestamp | null;
}

export interface RemovedStudent {
  uid: string;
  name: string;
  rollNumber: string;
  enrollmentNumber: string;
  email: string;
  phone: string;
  photoUrl: string;
  removedAt?: Timestamp | null;
  removedBy: string;
}

export interface AdminRecord {
  email: string;
  addedBy: string;
  createdAt?: Timestamp | null;
}
