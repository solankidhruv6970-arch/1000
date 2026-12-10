import React, { useEffect, useRef, useState } from 'react';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db } from '../firebase';
import type { CallParticipant, CallSession, CallSignal, Student } from '../types';
import { sanitizeSlugId } from '../utils/format';

interface CallOverlayProps {
  currentStudent: Student;
  activeCall: CallSession | null;
  incomingCall: CallSession | null;
  onAcceptIncoming: (call: CallSession) => void;
  onDeclineIncoming: (call: CallSession) => void;
  onCallEnded: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const RemoteVideoTile: React.FC<{
  participant: CallParticipant;
  stream?: MediaStream;
  speakerOn: boolean;
  isVideoCall: boolean;
}> = ({ participant, stream, speakerOn, isVideoCall }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
      audioRef.current.volume = speakerOn ? 1 : 0.45;
    }
  }, [stream, speakerOn]);

  const showVideo = isVideoCall && !participant.videoOff && !!stream;

  return (
    <div className="relative rounded-3xl overflow-hidden bg-slate-800 border border-slate-700/80 flex items-center justify-center min-h-[180px] h-full">
      <audio ref={audioRef} autoPlay playsInline />
      {showVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center gap-3 p-4">
          <div className="h-20 w-20 rounded-full bg-slate-700 overflow-hidden flex items-center justify-center text-2xl font-bold text-white">
            {participant.photo ? (
              <img
                src={participant.photo}
                alt={participant.name}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              participant.name.charAt(0).toUpperCase()
            )}
          </div>
          <p className="text-sm font-semibold text-white">{participant.name}</p>
        </div>
      )}

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
        <span className="rounded-lg bg-black/55 backdrop-blur-sm px-2.5 py-1 text-xs font-semibold text-white truncate">
          {participant.name}
        </span>
        {participant.audioMuted && (
          <span className="h-7 w-7 rounded-full bg-red-600/90 text-white flex items-center justify-center">
            <MicOff className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
    </div>
  );
};

export const CallOverlay: React.FC<CallOverlayProps> = ({
  currentStudent,
  activeCall,
  incomingCall,
  onAcceptIncoming,
  onDeclineIncoming,
  onCallEnded,
}) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [participants, setParticipants] = useState<CallParticipant[]>([]);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mediaError, setMediaError] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const processedSignalsRef = useRef<Set<string>>(new Set());

  // Incoming ringtone via Web Audio API
  useEffect(() => {
    if (!incomingCall || activeCall) return;
    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;

    const ring = () => {
      try {
        if (!ctx) {
          ctx = new AudioContext();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.setValueAtTime(660, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
      } catch {
        // Autoplay policy may block before interaction
      }
    };

    ring();
    intervalId = window.setInterval(ring, 2000);
    return () => {
      if (intervalId) window.clearInterval(intervalId);
      ctx?.close().catch(() => {});
    };
  }, [incomingCall, activeCall]);

  // Attach local video preview
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, videoOff]);

  // Main WebRTC + Firestore Signalling lifecycle when activeCall is open
  useEffect(() => {
    if (!activeCall) return;
    const callId = activeCall.id;
    let cancelled = false;
    setMediaError('');
    setVideoOff(activeCall.mode === 'audio');
    setAudioMuted(false);

    const cleanupPeers = () => {
      pcsRef.current.forEach((pc) => pc.close());
      pcsRef.current.clear();
      processedSignalsRef.current.clear();
      setRemoteStreams({});
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      setLocalStream(null);
    };

    const sendSignal = async (toUid: string, type: 'offer' | 'answer' | 'ice', payloadObj: unknown) => {
      const sigId = sanitizeSlugId('sig');
      await setDoc(doc(db, `calls/${callId}/signals`, sigId), {
        fromUid: currentStudent.uid,
        toUid,
        type,
        payload: JSON.stringify(payloadObj),
        createdAt: serverTimestamp(),
      });
    };

    const getOrCreatePeer = (remoteUid: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal(remoteUid, 'ice', e.candidate.toJSON()).catch(() => {});
        }
      };

      pc.ontrack = (e) => {
        const [stream] = e.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remoteUid]: stream }));
        }
      };

      pcsRef.current.set(remoteUid, pc);
      return pc;
    };

    let unsubParticipants: (() => void) | null = null;
    let unsubSignals: (() => void) | null = null;
    let unsubCallDoc: (() => void) | null = null;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: activeCall.mode === 'video' ? { facingMode: 'user' } : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
      } catch {
        setMediaError('माइक या कैमरा की अनुमति नहीं मिल पाई। कृपया ब्राउज़र अनुमति दें।');
      }

      // Join participants subcollection
      await setDoc(doc(db, `calls/${callId}/participants`, currentStudent.uid), {
        uid: currentStudent.uid,
        name: currentStudent.name,
        photo: currentStudent.photoUrl || '',
        audioMuted: false,
        videoOff: activeCall.mode === 'audio',
        joinedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'calls', callId), {
        status: 'active',
        participantUids: arrayUnion(currentStudent.uid),
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      // Listen for participants
      unsubParticipants = onSnapshot(
        collection(db, `calls/${callId}/participants`),
        async (snap) => {
          const list = snap.docs.map((d) => d.data() as CallParticipant);
          setParticipants(list);

          const activeUids = new Set(list.map((p) => p.uid));
          // Close stale peers
          pcsRef.current.forEach((pc, rUid) => {
            if (!activeUids.has(rUid)) {
              pc.close();
              pcsRef.current.delete(rUid);
              setRemoteStreams((prev) => {
                const copy = { ...prev };
                delete copy[rUid];
                return copy;
              });
            }
          });

          // Deterministic initiator: smaller UID creates offer
          for (const p of list) {
            if (p.uid === currentStudent.uid) continue;
            if (!pcsRef.current.has(p.uid)) {
              const pc = getOrCreatePeer(p.uid);
              if (currentStudent.uid < p.uid) {
                try {
                  const offer = await pc.createOffer();
                  await pc.setLocalDescription(offer);
                  await sendSignal(p.uid, 'offer', offer);
                } catch (err) {
                  console.error('Offer error:', err);
                }
              }
            }
          }
        },
        () => {}
      );

      // Listen for incoming WebRTC signals directed to me
      const sigQuery = query(
        collection(db, `calls/${callId}/signals`),
        where('toUid', '==', currentStudent.uid)
      );
      unsubSignals = onSnapshot(
        sigQuery,
        async (snap) => {
          for (const change of snap.docChanges()) {
            if (change.type !== 'added') continue;
            const sigId = change.doc.id;
            if (processedSignalsRef.current.has(sigId)) continue;
            processedSignalsRef.current.add(sigId);

            const sig = change.doc.data() as CallSignal;
            const pc = getOrCreatePeer(sig.fromUid);
            try {
              const parsed = JSON.parse(sig.payload);
              if (sig.type === 'offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(parsed));
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await sendSignal(sig.fromUid, 'answer', answer);
              } else if (sig.type === 'answer') {
                await pc.setRemoteDescription(new RTCSessionDescription(parsed));
              } else if (sig.type === 'ice') {
                await pc.addIceCandidate(new RTCIceCandidate(parsed));
              }
            } catch (err) {
              console.error('Signal processing error:', err);
            }
          }
        },
        () => {}
      );

      // Listen if call gets ended remotely (e.g. 1-to-1 hangup)
      unsubCallDoc = onSnapshot(
        doc(db, 'calls', callId),
        (snap) => {
          const data = snap.data() as CallSession | undefined;
          if (!data || data.status === 'ended') {
            cleanupPeers();
            onCallEnded();
          }
        },
        () => {}
      );
    })();

    return () => {
      cancelled = true;
      unsubParticipants?.();
      unsubSignals?.();
      unsubCallDoc?.();
      cleanupPeers();
    };
  }, [activeCall?.id]);

  const toggleMute = async () => {
    const next = !audioMuted;
    setAudioMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    if (activeCall) {
      await updateDoc(doc(db, `calls/${activeCall.id}/participants`, currentStudent.uid), {
        audioMuted: next,
      }).catch(() => {});
    }
  };

  const toggleVideo = async () => {
    if (!activeCall) return;
    const next = !videoOff;
    if (!next && localStreamRef.current && localStreamRef.current.getVideoTracks().length === 0) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
        const [vTrack] = camStream.getVideoTracks();
        if (vTrack) {
          localStreamRef.current.addTrack(vTrack);
          pcsRef.current.forEach((pc) => {
            pc.addTrack(vTrack, localStreamRef.current!);
          });
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
      } catch {
        setMediaError('कैमरा चालू नहीं हो सका।');
        return;
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    setVideoOff(next);
    await updateDoc(doc(db, `calls/${activeCall.id}/participants`, currentStudent.uid), {
      videoOff: next,
    }).catch(() => {});
  };

  const switchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!localStreamRef.current) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const [newTrack] = newStream.getVideoTracks();
      if (!newTrack) return;

      const oldTracks = localStreamRef.current.getVideoTracks();
      oldTracks.forEach((t) => {
        localStreamRef.current?.removeTrack(t);
        t.stop();
      });
      localStreamRef.current.addTrack(newTrack);

      pcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(newTrack);
      });
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    } catch {
      setMediaError('दूसरा कैमरा उपलब्ध नहीं है।');
    }
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    try {
      await deleteDoc(doc(db, `calls/${activeCall.id}/participants`, currentStudent.uid)).catch(
        () => {}
      );
      if (!activeCall.isGroup || participants.length <= 1) {
        await updateDoc(doc(db, 'calls', activeCall.id), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } finally {
      onCallEnded();
    }
  };

  // ---------------- INCOMING CALL RING SCREEN ----------------
  if (incomingCall && !activeCall) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0b1424]/95 backdrop-blur-lg text-white flex flex-col items-center justify-between p-8">
        <div className="text-center mt-10 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            {incomingCall.isGroup
              ? incomingCall.mode === 'video'
                ? 'इनकमिंग ग्रुप वीडियो कॉल'
                : 'इनकमिंग ग्रुप वॉइस कॉल'
              : incomingCall.mode === 'video'
              ? 'इनकमिंग वीडियो कॉल'
              : 'इनकमिंग वॉइस कॉल'}
          </p>
          <h2 className="text-2xl font-bold">{incomingCall.callerName}</h2>
        </div>

        <div className="h-32 w-32 rounded-full bg-slate-800 border-4 border-emerald-500/50 overflow-hidden flex items-center justify-center shadow-2xl">
          {incomingCall.callerPhoto ? (
            <img
              src={incomingCall.callerPhoto}
              alt={incomingCall.callerName}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="text-4xl font-bold">
              {incomingCall.callerName.charAt(0).toUpperCase()}
            </span>
          )}
        </div>

        <div className="w-full max-w-xs flex items-center justify-around mb-8">
          <button
            type="button"
            onClick={() => onDeclineIncoming(incomingCall)}
            className="flex flex-col items-center gap-2"
          >
            <div className="h-16 w-16 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center shadow-lg">
              <PhoneOff className="h-7 w-7" />
            </div>
            <span className="text-xs font-semibold">काटें</span>
          </button>

          <button
            type="button"
            onClick={() => onAcceptIncoming(incomingCall)}
            className="flex flex-col items-center gap-2"
          >
            <div className="h-16 w-16 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center shadow-lg">
              {incomingCall.mode === 'video' ? (
                <Video className="h-7 w-7" />
              ) : (
                <Phone className="h-7 w-7" />
              )}
            </div>
            <span className="text-xs font-semibold">उठाएं</span>
          </button>
        </div>
      </div>
    );
  }

  // ---------------- ACTIVE CALL SCREEN ----------------
  if (!activeCall) return null;

  const remoteParticipants = participants.filter((p) => p.uid !== currentStudent.uid);

  return (
    <div className="fixed inset-0 z-50 bg-[#0b1424] text-white flex flex-col">
      {/* Top Info */}
      <div className="px-5 py-4 flex items-center justify-between border-b border-white/10">
        <div>
          <h3 className="text-base font-bold">
            {activeCall.isGroup
              ? activeCall.mode === 'video'
                ? 'ग्रुप वीडियो कॉल'
                : 'ग्रुप वॉइस कॉल'
              : activeCall.calleeUid === currentStudent.uid
              ? activeCall.callerName
              : activeCall.calleeName}
          </h3>
          <p className="text-xs text-slate-300 tabular-nums">
            {remoteParticipants.length === 0
              ? 'कनेक्ट हो रहा है... प्रतीक्षा करें'
              : `${remoteParticipants.length + 1} प्रतिभागी जुड़े हैं`}
          </p>
        </div>
      </div>

      {mediaError && (
        <div className="mx-4 mt-3 rounded-xl bg-red-500/20 border border-red-500/40 px-4 py-2 text-xs text-red-200">
          {mediaError}
        </div>
      )}

      {/* Participant Tiles */}
      <div className="flex-1 p-4 overflow-y-auto">
        <div
          className={`h-full grid gap-3 ${
            remoteParticipants.length <= 1
              ? 'grid-cols-1 md:grid-cols-2'
              : 'grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {/* Local Tile */}
          <div className="relative rounded-3xl overflow-hidden bg-slate-800 border border-slate-700 flex items-center justify-center min-h-[180px] h-full">
            {!videoOff && localStream ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 p-4">
                <div className="h-20 w-20 rounded-full bg-slate-700 overflow-hidden flex items-center justify-center text-2xl font-bold">
                  {currentStudent.photoUrl ? (
                    <img
                      src={currentStudent.photoUrl}
                      alt={currentStudent.name}
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    currentStudent.name.charAt(0).toUpperCase()
                  )}
                </div>
                <p className="text-sm font-semibold">{currentStudent.name} (आप)</p>
              </div>
            )}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
              <span className="rounded-lg bg-black/55 px-2.5 py-1 text-xs font-semibold">
                आप
              </span>
              {audioMuted && (
                <span className="h-7 w-7 rounded-full bg-red-600/90 flex items-center justify-center">
                  <MicOff className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          </div>

          {/* Remote Tiles */}
          {remoteParticipants.map((rp) => (
            <RemoteVideoTile
              key={rp.uid}
              participant={rp}
              stream={remoteStreams[rp.uid]}
              speakerOn={speakerOn}
              isVideoCall={activeCall.mode === 'video'}
            />
          ))}
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div className="px-4 py-5 bg-slate-900/95 border-t border-white/10 flex flex-wrap items-center justify-center gap-3 sm:gap-5 pb-safe">
        <button
          type="button"
          onClick={toggleMute}
          className={`min-h-[52px] min-w-[52px] px-3 rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            audioMuted ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white'
          }`}
        >
          {audioMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          <span>माइक</span>
        </button>

        <button
          type="button"
          onClick={toggleVideo}
          className={`min-h-[52px] min-w-[52px] px-3 rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            videoOff ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white'
          }`}
        >
          {videoOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
          <span>कैमरा</span>
        </button>

        <button
          type="button"
          onClick={() => setSpeakerOn((v) => !v)}
          className={`min-h-[52px] min-w-[52px] px-3 rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            speakerOn ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-300'
          }`}
        >
          {speakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          <span>स्पीकर</span>
        </button>

        <button
          type="button"
          onClick={switchCamera}
          className="min-h-[52px] min-w-[52px] px-3 rounded-2xl bg-white/10 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-semibold"
        >
          <RefreshCw className="h-5 w-5" />
          <span>कैमरा बदलें</span>
        </button>

        <button
          type="button"
          onClick={handleEndCall}
          className="min-h-[52px] px-5 rounded-2xl bg-red-600 hover:bg-red-700 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-bold shadow-lg"
        >
          <PhoneOff className="h-5 w-5" />
          <span>कॉल समाप्त</span>
        </button>
      </div>
    </div>
  );
};
