import React, { useState, useEffect, useRef } from 'react';
import { X, Calendar, Camera, UserPlus, Mic, AlertCircle, CheckCircle2, Sparkles, Check, Plus, Clock, Loader2, Upload, Square } from 'lucide-react';
import { store, MeetingPreviewDraft } from '../services/store';
import { MeetingType, MeetingProvider } from '../types';
import { formatMeetingSchedule } from '../utils/date';
import { transcribeAudioWithGemini, getStoredGeminiApiKey } from '../services/geminiAudioTranscribe';
import { MeetingPreviewConfirmCard } from './MeetingPreviewConfirmCard';

interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  isOpen,
  onClose,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'paste' | 'voice' | 'card' | 'person'>('paste');

  // 予定貼り付け・入力状態
  const [pasteText, setPasteText] = useState('');
  const [participantName, setParticipantName] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [transcriptInput, setTranscriptInput] = useState('');
  const [preContextNote, setPreContextNote] = useState('');
  const [previewDraft, setPreviewDraft] = useState<MeetingPreviewDraft | null>(null);
  const [isCommittingDraft, setIsCommittingDraft] = useState(false);
  const [scheduledTime, setScheduledTime] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [meetingType, setMeetingType] = useState<MeetingType>('1to1');
  const [meetingProvider, setMeetingProvider] = useState<MeetingProvider>('zoom');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [parsedResult, setParsedResult] = useState<any>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isVoiceAnalyzing, setIsVoiceAnalyzing] = useState(false);
  const [voiceStep, setVoiceStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [voiceElapsedSec, setVoiceElapsedSec] = useState(0);
  const [isLiveRecording, setIsLiveRecording] = useState(false);
  const [liveRecSec, setLiveRecSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!isLiveRecording) {
      setLiveRecSec(0);
      return;
    }
    const timer = setInterval(() => {
      setLiveRecSec(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isLiveRecording]);

  const handleAnalyzeAudioFile = async (audioFile: File) => {
    if (isVoiceAnalyzing) return;
    setIsVoiceAnalyzing(true);
    setVoiceStep(1);
    try {
      const apiKey = getStoredGeminiApiKey();
      const result = await transcribeAudioWithGemini(audioFile, apiKey);
      setVoiceStep(2);
      const newMeeting = store.createMeeting({
        title: result.partner_name ? `${result.partner_name}様と1to1面談` : '録音から自動解析された面談',
        participant_name: result.partner_name || undefined,
        meeting_type: '1to1',
        provider: 'zoom',
        scheduled_start_at: new Date().toISOString(),
      });
      store.applyGeminiAudioResult(newMeeting.id, result);
      if (result.full_transcript && result.full_transcript.length > 80) {
        await Promise.race([
          store.refineMeetingSummaryWithAI(newMeeting.id, result.full_transcript),
          new Promise(resolve => setTimeout(resolve, 35000)),
        ]);
      }
      setVoiceStep(3);
      await store.pushStateToCloud().catch(() => {});
      setVoiceStep(4);
      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        setIsVoiceAnalyzing(false);
        setVoiceStep(0);
        setTranscriptInput('');
        onRefresh();
        onClose();
      }, 700);
    } catch (e: any) {
      setIsVoiceAnalyzing(false);
      setVoiceStep(0);
      alert('音声AI解析エラー:\n' + (e?.message || String(e)));
    }
  };

  const handleStartLiveRecording = async () => {
    if (isLiveRecording || isVoiceAnalyzing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          const file = new File([blob], `live-meeting-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
          await handleAnalyzeAudioFile(file);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start(1000);
      setIsLiveRecording(true);
    } catch {
      alert('マイクへのアクセスが許可されていません。ブラウザのマイク許可をONにするか、音声ファイル・文字起こしを貼り付けてください。');
    }
  };

  const handleStopLiveRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      setIsLiveRecording(false);
      mediaRecorderRef.current.stop();
    }
  };

  useEffect(() => {
    if (!isVoiceAnalyzing) {
      setVoiceElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setVoiceElapsedSec(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isVoiceAnalyzing]);

  const setPresetSchedule = (daysOffset: number, hour: number, minute: number = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    d.setHours(hour, minute, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    setScheduledTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };

  // 人物追加状態
  const [personName, setPersonName] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [company, setCompany] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>(['BNI']);
  const [customTagInput, setCustomTagInput] = useState('');
  const [isAddingTagInput, setIsAddingTagInput] = useState(false);

  if (!isOpen) return null;

  const handleParse = (text: string) => {
    setPasteText(text);
    if (text.trim().length >= 2) {
      const res = store.parseMeetingIntent(text);
      setParsedResult(res);
      if (res?.extracted) {
        if (res.extracted.candidate_participants && res.extracted.candidate_participants[0]?.name) {
          setParticipantName(res.extracted.candidate_participants[0].name);
        }
        if (res.extracted.suggested_type) {
          setMeetingType(res.extracted.suggested_type);
        }
        if (res.extracted.provider) {
          setMeetingProvider(res.extracted.provider as any);
        }
        if (res.extracted.meeting_url) {
          setMeetingUrl(res.extracted.meeting_url);
        }
        if (res.extracted.has_detected_date && res.extracted.scheduled_start_at) {
          const d = new Date(res.extracted.scheduled_start_at);
          const pad = (n: number) => String(n).padStart(2, '0');
          setScheduledTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
        }
      }
    } else {
      setParsedResult(null);
    }
  };

  const handleCreateMeeting = () => {
    const finalParticipant =
      participantName.trim() ||
      (pasteText.trim() ? store.parseMeetingIntent(pasteText.trim()).extracted.candidate_participants[0]?.name || '' : '');
    const finalTitle = meetingTitle.trim() || (finalParticipant ? `${finalParticipant}様と${meetingType === '1to1' ? '1to1面談' : '打合せ'}` : '面談予定');
    const finalDate = scheduledTime ? new Date(scheduledTime).toISOString() : new Date().toISOString();

    store.createMeeting({
      title: finalTitle,
      participant_name: finalParticipant || undefined,
      meeting_type: meetingType,
      provider: meetingProvider,
      meeting_url: meetingUrl.trim() || undefined,
      scheduled_start_at: finalDate,
      raw_invite_text: pasteText.trim() || undefined,
      host_type: 'self',
    });

    onRefresh();
    store.pushStateToCloud().then((updated) => {
      if (updated) onRefresh();
    }).catch(() => {});

    setIsSuccess(true);
    setTimeout(() => {
      setIsSuccess(false);
      setPasteText('');
      setMeetingTitle('');
      setParticipantName('');
      setMeetingUrl('');
      setParsedResult(null);
      onRefresh();
      onClose();
    }, 600);
  };

  const handleCreatePerson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim()) return;

    const newP = store.createPerson({
      display_name: personName,
      phonetic_name: phonetic,
      category_tags: selectedTags.length > 0 ? selectedTags : ['BNI'],
    });

    if (company.trim()) {
      store.addOrganizationMembership(newP.id, company, '代表');
    }

    onRefresh();
    store.pushStateToCloud().then((updated) => {
      if (updated) onRefresh();
    }).catch(() => {});

    setIsSuccess(true);
    setTimeout(() => {
      setIsSuccess(false);
      setPersonName('');
      setPhonetic('');
      setCompany('');
      setSelectedTags(['BNI']);
      onRefresh();
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-apple-card dark:bg-apple-darkCard rounded-3xl border border-apple-border dark:border-apple-darkBorder shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* モーダルヘッダー */}
        <div className="flex items-center justify-between p-4 border-b border-apple-border dark:border-apple-darkBorder shrink-0">
          <div className="flex items-center space-x-2">
            <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              {previewDraft ? '保存前の3秒確認' : 'クイック追加'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-full text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* タブバー（確認カード表示中は非表示にしてスマホ視認性を最大化） */}
        {!previewDraft && (
        <div className="flex border-b border-apple-border dark:border-apple-darkBorder p-1.5 bg-neutral-100/50 dark:bg-neutral-800/40 text-xs shrink-0">
          <button
            onClick={() => setActiveTab('voice')}
            className={`flex-1 py-2 rounded-xl flex items-center justify-center space-x-1.5 font-medium transition-all ${
              activeTab === 'voice' ? 'bg-white dark:bg-neutral-700 shadow-sm text-purple-600 dark:text-purple-400 font-bold' : 'text-neutral-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>文字起こし登録</span>
          </button>
          <button
            onClick={() => setActiveTab('paste')}
            className={`flex-1 py-2 rounded-xl flex items-center justify-center space-x-1.5 font-medium transition-all ${
              activeTab === 'paste' ? 'bg-white dark:bg-neutral-700 shadow-sm text-apple-blue dark:text-apple-darkBlue' : 'text-neutral-500'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>予定を貼る</span>
          </button>
          <button
            onClick={() => setActiveTab('card')}
            className={`flex-1 py-2 rounded-xl flex items-center justify-center space-x-1.5 font-medium transition-all ${
              activeTab === 'card' ? 'bg-white dark:bg-neutral-700 shadow-sm text-apple-blue dark:text-apple-darkBlue' : 'text-neutral-500'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>名刺を撮る</span>
          </button>
          <button
            onClick={() => setActiveTab('person')}
            className={`flex-1 py-2 rounded-xl flex items-center justify-center space-x-1.5 font-medium transition-all ${
              activeTab === 'person' ? 'bg-white dark:bg-neutral-700 shadow-sm text-apple-blue dark:text-apple-darkBlue' : 'text-neutral-500'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>人物を追加</span>
          </button>
        </div>
        )}

        {/* タブコンテンツ */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {isSuccess && (
            <div className="p-3 bg-apple-green/10 dark:bg-apple-darkGreen/20 text-apple-green dark:text-apple-darkGreen rounded-xl text-sm flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>正常に登録が完了しました</span>
            </div>
          )}

          {/* 1. 予定貼り付け・直接登録 */}
          {activeTab === 'paste' && (
            <div className="space-y-4">
              <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                <strong>💡 Zoom前は情報がなくて当然です:</strong> LINEでZoomリンクや日程だけ届いた段階でサクッと登録できます。最初はLINE表示名（ken、たろう等）や空欄でOK。Zoom中に自己紹介や名刺交換をした段階で、1タップで本名カルテへ確定できます。
              </div>

              {/* テキスト貼り付けエリア */}
              <div>
                <textarea
                  value={pasteText}
                  onChange={(e) => handleParse(e.target.value)}
                  placeholder="例: LINEで送られてきたZoomのURLや日時をそのまま貼り付け&#10;https://us02web.zoom.us/j/81234567890?pwd=xxxx"
                  rows={3}
                  className="w-full p-3 rounded-2xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-apple-blue/50"
                />

                {/* サンプル文面挿入ボタン */}
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => handleParse("https://us02web.zoom.us/j/81234567890?pwd=test123\n11/15 14:00〜")}
                    className="text-[11px] text-apple-blue dark:text-apple-darkBlue hover:underline"
                  >
                    ＋Zoom URLのみ（相手未特定）
                  </button>
                  <span className="text-neutral-300 dark:text-neutral-700">|</span>
                  <button
                    type="button"
                    onClick={() => handleParse("山田太郎さんと次回1to1です！\n日時: 11/15 14:00〜15:00\nZoom: https://us02web.zoom.us/j/81234567890?pwd=test123")}
                    className="text-[11px] text-apple-blue dark:text-apple-darkBlue hover:underline"
                  >
                    ＋名前入りZoom文面例
                  </button>
                  <span className="text-neutral-300 dark:text-neutral-700">|</span>
                  <button
                    type="button"
                    onClick={() => handleParse("Google Meetでの打合せ\n日時: 11/20 10:00〜\nhttps://meet.google.com/abc-defg-hij")}
                    className="text-[11px] text-apple-blue dark:text-apple-darkBlue hover:underline"
                  >
                    ＋Google Meet文面例
                  </button>
                </div>
              </div>

              {/* 重複検知警告 */}
              {parsedResult?.is_duplicate && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>同一番号の既存会議を検知:</strong> すでに登録済みの予定が存在します。重複登録を防ぐため別会議か確認してください。
                  </div>
                </div>
              )}

              {/* 日時自動抽出ステータス */}
              {pasteText.trim().length > 3 && parsedResult && (
                <div className={`p-3 rounded-2xl text-xs flex items-center space-x-2 ${
                  parsedResult.extracted?.has_detected_date
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                }`}>
                  {parsedResult.extracted?.has_detected_date ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <strong>日時を自動抽出しました:</strong> {formatMeetingSchedule(new Date(scheduledTime).toISOString()).fullDateText} {formatMeetingSchedule(new Date(scheduledTime).toISOString()).timeText}
                      </div>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <strong>案内文から日時は未検出です:</strong> 下記の「面談予定日時」から何日何時かを選択してください。
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* 予定詳細・直接編集フォーム */}
              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-800/50 border border-apple-border dark:border-apple-darkBorder space-y-3">
                <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
                  <span>登録内容</span>
                  {parsedResult && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-apple-blue/10 text-apple-blue dark:text-apple-darkBlue font-medium">
                      テキストから自動抽出完了
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-neutral-500 mb-1">
                      相手のお名前（LINE名・仮名でOK / 空欄可）
                    </label>
                    <input
                      type="text"
                      value={participantName}
                      onChange={(e) => setParticipantName(e.target.value)}
                      placeholder="例: LINE名「ken」や「たろう」"
                      className="w-full p-2 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-1 focus:ring-apple-blue"
                    />
                  </div>

                  <div>
                    <label className="block text-neutral-500 mb-1">面談種別</label>
                    <select
                      value={meetingType}
                      onChange={(e) => setMeetingType(e.target.value as MeetingType)}
                      className="w-full p-2 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-1 focus:ring-apple-blue"
                    >
                      <option value="1to1">BNI 1to1面談</option>
                      <option value="business_meeting">商談・打合せ</option>
                      <option value="internal_meeting">社内・チーム</option>
                      <option value="networking">交流会・イベント</option>
                      <option value="other">その他</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-neutral-500 font-semibold flex items-center space-x-1">
                        <Calendar className="w-3.5 h-3.5 text-apple-blue" />
                        <span>面談予定日時（何日何時から） *</span>
                      </label>
                      {scheduledTime && (
                        <span className="text-[11px] font-bold text-apple-blue dark:text-apple-darkBlue flex items-center space-x-1 bg-apple-blue/10 dark:bg-apple-darkBlue/20 px-2 py-0.5 rounded-md">
                          <Clock className="w-3 h-3" />
                          <span>{formatMeetingSchedule(new Date(scheduledTime).toISOString()).fullDateText} {formatMeetingSchedule(new Date(scheduledTime).toISOString()).timeText}</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="datetime-local"
                        required
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        className="w-full p-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-apple-blue shadow-2xs"
                      />

                      {/* クイック選択プリセット */}
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(0, 15, 0)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-neutral-200/80 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium"
                        >
                          今日 15:00
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(0, 19, 0)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-neutral-200/80 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium"
                        >
                          今日 19:00
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(1, 10, 0)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-apple-blue/10 hover:bg-apple-blue/20 text-apple-blue font-bold"
                        >
                          明日 10:00
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(1, 14, 0)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-apple-blue/10 hover:bg-apple-blue/20 text-apple-blue font-bold"
                        >
                          明日 14:00
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(1, 21, 30)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 font-bold"
                        >
                          明日 21:30
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetSchedule(2, 14, 0)}
                          className="px-2 py-1 rounded-lg text-[10px] bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 font-semibold"
                        >
                          明後日 14:00
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-neutral-500 mb-1">開催ツール</label>
                      <select
                        value={meetingProvider}
                        onChange={(e) => setMeetingProvider(e.target.value as MeetingProvider)}
                        className="w-full p-2 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-1 focus:ring-apple-blue"
                      >
                        <option value="zoom">Zoom</option>
                        <option value="google_meet">Google Meet</option>
                        <option value="in_person">対面・リアル面談</option>
                        <option value="phone">電話</option>
                        <option value="other">その他</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-neutral-500 mb-1">会議URL / 場所</label>
                      <input
                        type="text"
                        value={meetingUrl}
                        onChange={(e) => setMeetingUrl(e.target.value)}
                        placeholder="https://us02web.zoom.us/j/... または場所"
                        className="w-full p-2 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-xs text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-1 focus:ring-apple-blue"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-neutral-500 mb-1 text-xs">予定タイトル（任意）</label>
                  <input
                    type="text"
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                    placeholder={participantName ? `${participantName}様と${meetingType === '1to1' ? '1to1面談' : '打合せ'}` : '面談予定'}
                    className="w-full p-2 rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-xs text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-1 focus:ring-apple-blue"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCreateMeeting}
                  disabled={!participantName.trim() && !pasteText.trim() && !meetingTitle.trim() && !meetingUrl.trim()}
                  className="w-full py-3 rounded-xl bg-apple-blue dark:bg-apple-darkBlue text-white font-medium text-xs hover:opacity-90 active:scale-[0.98] transition-all shadow-sm disabled:opacity-40 disabled:cursor-not-allowed mt-2"
                >
                  予定を登録する
                </button>
              </div>
            </div>
          )}

          {/* 2. 名刺スキャン */}
          {activeTab === 'card' && (
            <div className="space-y-4 text-center py-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400">
                <Camera className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">名刺の撮影・アップロード</h3>
                <p className="text-xs text-neutral-500 mt-1 max-w-xs mx-auto">
                  片面または両面の名刺を撮影してください。文字だけを抽出し、原画像と並列で確認できます。
                </p>
              </div>

              <div className="p-4 border-2 border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    store.simulateCardOCR('https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=600');
                    setIsSuccess(true);
                    setTimeout(() => {
                      setIsSuccess(false);
                      onRefresh();
                      onClose();
                    }, 1000);
                  }}
                  className="px-4 py-2 bg-apple-blue dark:bg-apple-darkBlue text-white rounded-xl text-xs font-medium hover:opacity-90 transition-opacity"
                >
                  サンプル名刺（鈴木 一郎様）をスキャン模擬実行
                </button>
              </div>
            </div>
          )}

          {/* 3. 人物手動追加 */}
          {activeTab === 'person' && (
            <form onSubmit={handleCreatePerson} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">お名前 *</label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="例: 佐藤 花子"
                  className="w-full p-2.5 rounded-xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">ふりがな</label>
                <input
                  type="text"
                  value={phonetic}
                  onChange={(e) => setPhonetic(e.target.value)}
                  placeholder="例: さとう はなこ"
                  className="w-full p-2.5 rounded-xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">会社名</label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="例: 株式会社サンプル"
                  className="w-full p-2.5 rounded-xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  所属カテゴリー（手動選択・複数可）
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {store.getCategories().map(cat => {
                    const isSelected = selectedTags.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedTags(selectedTags.filter(t => t !== cat));
                          } else {
                            setSelectedTags([...selectedTags, cat]);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all flex items-center space-x-1 ${
                          isSelected
                            ? 'bg-apple-blue text-white border-apple-blue shadow-sm'
                            : 'bg-neutral-100/80 dark:bg-neutral-800/80 border-apple-border dark:border-apple-darkBorder text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {isSelected ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        <span>{cat}</span>
                      </button>
                    );
                  })}
                </div>

                {isAddingTagInput ? (
                  <div className="flex items-center space-x-1 mt-1">
                    <input
                      type="text"
                      placeholder="新カテゴリー名 (例: 幹部)"
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      className="flex-1 p-1.5 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-apple-blue"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = customTagInput.trim();
                        if (trimmed) {
                          store.addCategory(trimmed);
                          if (!selectedTags.includes(trimmed)) {
                            setSelectedTags([...selectedTags, trimmed]);
                          }
                          setCustomTagInput('');
                          setIsAddingTagInput(false);
                        }
                      }}
                      className="px-2.5 py-1.5 bg-apple-blue text-white text-xs rounded-lg font-medium"
                    >
                      追加
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingTagInput(false)}
                      className="text-xs text-neutral-400 px-1"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingTagInput(true)}
                    className="text-xs text-apple-blue hover:underline flex items-center space-x-0.5 mt-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>新カテゴリーを作成して追加</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-apple-blue dark:bg-apple-darkBlue text-white font-medium text-xs hover:opacity-90 active:scale-[0.98] transition-all shadow-sm mt-2"
              >
                人物カルテを作成
              </button>
            </form>
          )}

          {/* 録音・文字起こしから事後AI一括自動登録 */}
          {activeTab === 'voice' && (
            <div className="space-y-4">
              {previewDraft ? (
                <MeetingPreviewConfirmCard
                  draft={previewDraft}
                  onChange={setPreviewDraft}
                  isCommitting={isCommittingDraft}
                  onBack={() => setPreviewDraft(null)}
                  onConfirm={async () => {
                    if (!previewDraft || isCommittingDraft) return;
                    setIsCommittingDraft(true);
                    try {
                      store.commitMeetingPreviewDraft(previewDraft);
                      await store.pushStateToCloud().catch(() => {});
                      setIsSuccess(true);
                      setTimeout(() => {
                        setIsSuccess(false);
                        setIsCommittingDraft(false);
                        setPreviewDraft(null);
                        setTranscriptInput('');
                        setPreContextNote('');
                        onRefresh();
                        onClose();
                      }, 500);
                    } catch (err: any) {
                      setIsCommittingDraft(false);
                      alert(err?.message || '保存中にエラーが発生しました');
                    }
                  }}
                />
              ) : (
                <>
                  <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-xs text-purple-900 dark:text-purple-200 leading-relaxed">
                    <strong>⚡ スマホ・Zoom無料版ともに「文字起こしコピペ」が最速・最推奨！</strong>
                    <p className="mt-1">
                      文字起こしを貼り付けてAI解析すると、<strong>保存前に3秒確認カード</strong>が表示されます。氏名・401公式チャプター・書き言葉要約を確認してから確定できるため誤登録を防ぎます。
                    </p>
                  </div>

                  {/* 任意の1行事前メモ・LINE案内文 */}
                  <div className="space-y-1">
                    <label className="block text-neutral-600 dark:text-neutral-300 text-[11px] font-bold">
                      📝 事前メモ・LINE紹介文（任意・会話に出ないチャプターや漢字氏名を補足）
                    </label>
                    <input
                      type="text"
                      value={preContextNote}
                      disabled={isVoiceAnalyzing}
                      onChange={(e) => setPreContextNote(e.target.value)}
                      placeholder="例：東京 インパクトチャプター 金井様 / 志チャプター 木原みどり様"
                      className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-purple-500/40 disabled:opacity-60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-neutral-700 dark:text-neutral-200 text-xs font-bold">
                        📋 文字起こしテキスト・面談メモを貼り付け（最推奨）
                      </label>
                      <button
                        type="button"
                        disabled={isVoiceAnalyzing}
                        onClick={async () => {
                          try {
                            const clip = await navigator.clipboard.readText();
                            if (clip && clip.trim()) {
                              setTranscriptInput(clip);
                            }
                          } catch {
                            // clipboard permission denied; user can paste manually
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-purple-600/10 hover:bg-purple-600/20 text-purple-700 dark:text-purple-300 text-[11px] font-bold transition-colors"
                      >
                        📋 コピーした文字をワンタップ貼付
                      </button>
                    </div>
                    <textarea
                      value={transcriptInput}
                      disabled={isVoiceAnalyzing}
                      onChange={(e) => setTranscriptInput(e.target.value)}
                      placeholder="Zoomの文字起こしやスマホの文字起こしアプリ・面談メモをここに貼り付けてください（キーボードの🎙️音声入力で要点を喋って入力してもOK）。"
                      rows={6}
                      className="w-full p-3 rounded-2xl bg-neutral-100/80 dark:bg-neutral-800/80 border border-apple-border dark:border-apple-darkBorder text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-purple-500/50 disabled:opacity-60"
                    />
                  </div>

                  {/* サブオプション：PCでの直接録音 & 音声ファイルアップロード */}
                  <div className="p-3 rounded-2xl bg-neutral-100/70 dark:bg-neutral-800/60 border border-apple-border dark:border-apple-darkBorder space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 flex items-center space-x-1.5">
                        <Mic className="w-3.5 h-3.5 text-red-500" />
                        <span>補助機能：PCでの直接録音・音声ファイル取込（Wi-Fi環境推奨）</span>
                      </span>
                      <span className="text-[10px] text-neutral-400">※録音同意を得て利用</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {!isLiveRecording ? (
                        <button
                          type="button"
                          disabled={isVoiceAnalyzing}
                          onClick={handleStartLiveRecording}
                          className="py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition-all active:scale-[0.98]"
                        >
                          <Mic className="w-3.5 h-3.5" />
                          <span>🔴 この場で直接録音を開始</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStopLiveRecording}
                          className="py-2 px-3 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold text-xs flex items-center justify-center space-x-1.5 shadow-md animate-pulse"
                        >
                          <Square className="w-3.5 h-3.5 text-red-500 fill-red-500" />
                          <span>⏹ 録音停止してAI自動登録 ({Math.floor(liveRecSec / 60)}:{String(liveRecSec % 60).padStart(2, '0')})</span>
                        </button>
                      )}

                      <label className="py-2 px-3 rounded-xl bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold text-xs flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs transition-all">
                        <Upload className="w-3.5 h-3.5 text-purple-600" />
                        <span>📁 録音ファイル(.m4a/.mp3)選択</span>
                        <input
                          type="file"
                          accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.mp4,.webm"
                          disabled={isVoiceAnalyzing || isLiveRecording}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAnalyzeAudioFile(f);
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {!isVoiceAnalyzing && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTranscriptInput(`高橋: はじめまして！本日は面談のお時間ありがとうございます。株式会社タカハシ看板デザイン 代表取締役の高橋誠治です。
自分: はじめまして、よろしくお願いします！
高橋: 私はBNI京都南チャプターに所属しておりまして、カテゴリーは屋外広告・看板施工です。最近は新規出店される町家カフェやクリニックのLED電飾看板を多く手掛けています。
自分: 素晴らしいですね！どんな方をご紹介すると喜ばれますか？
高橋: これから京都市内で新規開業やリニューアルオープンを控えている飲食店オーナー様がいらっしゃれば是非ご紹介いただきたいです。
自分: わかりました。来週、心当たりのカフェオーナーの佐藤さんに声をかけてみますね。
高橋: 本当にありがとうございます！次回までに当社の施工実績カタログと事例集をお送りしますね。`)}
                        className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline flex items-center space-x-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>＋高橋様の自己紹介・看板業・約束サンプル文面を挿入</span>
                      </button>
                    </div>
                  )}

                  {isVoiceAnalyzing && (
                    <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-600/10 via-indigo-600/10 to-blue-600/10 dark:from-purple-950/60 dark:via-indigo-950/60 dark:to-blue-950/60 border-2 border-purple-500/60 dark:border-purple-500/50 space-y-3 shadow-md animate-fadeIn">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 text-purple-700 dark:text-purple-200 font-bold text-xs">
                          <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-300 shrink-0" />
                          <span>Gemini AI が面談全文を高精度解析中...</span>
                        </div>
                        <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-purple-600/15 text-purple-700 dark:text-purple-200">
                          {voiceElapsedSec}秒経過（目安5〜10秒）
                        </span>
                      </div>

                      {/* アニメーション進捗バー */}
                      <div className="w-full h-2 rounded-full bg-purple-200/70 dark:bg-purple-900/60 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-600 via-indigo-500 to-blue-500 transition-all duration-700 ease-out rounded-full"
                          style={{
                            width:
                              voiceStep === 1
                                ? '35%'
                                : voiceStep === 2
                                  ? '75%'
                                  : voiceStep === 3
                                    ? '92%'
                                    : voiceStep === 4
                                      ? '100%'
                                      : '15%',
                          }}
                        />
                      </div>

                      {/* 3ステップリアルタイム進捗チェックリスト */}
                      <div className="space-y-1.5 text-[11px]">
                        <div className="flex items-center space-x-2 text-emerald-700 dark:text-emerald-300 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                          <span>1. 相槌圧縮・全国401公式BNIチャプター事前照合完了</span>
                        </div>
                        <div
                          className={`flex items-center space-x-2 ${
                            voiceStep >= 3
                              ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                              : 'text-purple-800 dark:text-purple-200 font-bold'
                          }`}
                        >
                          {voiceStep >= 3 ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-purple-600" />
                          )}
                          <span>2. 書き言葉要約・証拠チェック・品質ゲート検証中...</span>
                        </div>
                        <div
                          className={`flex items-center space-x-2 ${
                            voiceStep >= 3
                              ? 'text-purple-800 dark:text-purple-200 font-bold'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {voiceStep >= 4 ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                          ) : voiceStep === 3 ? (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-purple-600" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>3. 保存前の3秒確認カードを生成中...</span>
                        </div>
                      </div>

                      <p className="text-[10px] text-purple-700/80 dark:text-purple-300/80 font-medium">
                        ※解析が終わると確認カードが表示されます。内容を確認してから保存できます。
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isVoiceAnalyzing || !transcriptInput.trim()}
                    onClick={async () => {
                      if (!transcriptInput.trim() || isVoiceAnalyzing) return;
                      setIsVoiceAnalyzing(true);
                      setVoiceStep(1);
                      try {
                        setVoiceStep(2);
                        const draft = await Promise.race([
                          store.previewMeetingFromTranscript(transcriptInput.trim(), {
                            preContextNote: preContextNote.trim() || undefined,
                            meetingType: '1to1',
                          }),
                          new Promise<MeetingPreviewDraft>((_, reject) =>
                            setTimeout(() => reject(new Error('AI解析がタイムアウトしました。再度お試しください。')), 60000)
                          ),
                        ]);
                        setVoiceStep(4);
                        setIsVoiceAnalyzing(false);
                        setVoiceStep(0);
                        setPreviewDraft(draft);
                      } catch (err: any) {
                        setIsVoiceAnalyzing(false);
                        setVoiceStep(0);
                        alert(err?.message || '解析中にエラーが発生しました');
                      }
                    }}
                    className={`w-full py-3.5 min-h-[44px] rounded-xl font-bold text-xs shadow-md transition-all flex items-center justify-center space-x-2 active:scale-[0.98] ${
                      isVoiceAnalyzing
                        ? 'bg-purple-800 text-white cursor-wait ring-2 ring-purple-400/50'
                        : 'bg-purple-600 hover:bg-purple-700 disabled:opacity-60 disabled:cursor-not-allowed text-white'
                    }`}
                  >
                    {isVoiceAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>AI高精度解析を実行中...（そのままお待ちください）</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>AIで解析して確認カードを表示</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
