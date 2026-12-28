import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Sparkles,
  Building2,
  User,
  Award,
  FileText,
  ListChecks,
  Loader2,
} from 'lucide-react';
import { MeetingPreviewDraft } from '../services/store';
import { BNIChapterPicker } from './BNIChapterPicker';

interface MeetingPreviewConfirmCardProps {
  draft: MeetingPreviewDraft;
  onChange: (updated: MeetingPreviewDraft) => void;
  onConfirm: () => void;
  onBack: () => void;
  isCommitting?: boolean;
  confirmLabel?: string;
}

export const MeetingPreviewConfirmCard: React.FC<MeetingPreviewConfirmCardProps> = ({
  draft,
  onChange,
  onConfirm,
  onBack,
  isCommitting = false,
  confirmLabel = 'この内容で確定して保存',
}) => {
  const needsNameAttention = !draft.realName.trim() || draft.fieldStatus.name !== 'verified';
  const needsChapterAttention = !draft.bniChapter.trim() || draft.fieldStatus.bniChapter === 'needs_review';
  const canConfirm = draft.realName.trim().length >= 1 && !isCommitting;

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* 品質ゲートステータスバナー */}
      {draft.warnings.length === 0 ? (
        <div className="p-3.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start space-x-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5">
            <div className="font-bold">AI品質チェック合格（書き言葉・401公式チャプター照合済み）</div>
            <p className="text-[11px] opacity-85">
              内容に問題がなければ「確定して保存」をタップしてください（約3秒で完了）。
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-amber-50/95 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/70 space-y-1.5">
          <div className="flex items-center space-x-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>保存前に確認をおすすめします（{draft.warnings.length}件）</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
            {draft.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. お相手氏名・フリガナ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="space-y-1">
          <label className="flex items-center justify-between font-bold text-neutral-700 dark:text-neutral-200">
            <span className="flex items-center space-x-1">
              <User className="w-3.5 h-3.5 text-apple-blue" />
              <span>お相手氏名 *</span>
            </span>
            {needsNameAttention && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 font-semibold">
                要確認
              </span>
            )}
          </label>
          <input
            type="text"
            value={draft.realName}
            onChange={(e) =>
              onChange({
                ...draft,
                realName: e.target.value,
                fieldStatus: {
                  ...draft.fieldStatus,
                  name: e.target.value.trim() ? 'verified' : 'missing',
                },
              })
            }
            placeholder="例：金井 太郎"
            className={`w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-neutral-50 dark:bg-neutral-900 border text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold focus:outline-none focus:ring-2 ${
              needsNameAttention
                ? 'border-amber-400 dark:border-amber-600 focus:ring-amber-500/40'
                : 'border-apple-border dark:border-apple-darkBorder focus:ring-apple-blue/40'
            }`}
          />
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-neutral-600 dark:text-neutral-300">
            ふりがな（任意）
          </label>
          <input
            type="text"
            value={draft.phoneticName}
            onChange={(e) => onChange({ ...draft, phoneticName: e.target.value })}
            placeholder="例：カナイ タロウ"
            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
          />
        </div>
      </div>

      {/* 2. 会社名・役職 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="space-y-1">
          <label className="flex items-center space-x-1 font-bold text-neutral-700 dark:text-neutral-200">
            <Building2 className="w-3.5 h-3.5 text-apple-blue" />
            <span>会社名・屋号</span>
          </label>
          <input
            type="text"
            value={draft.companyName}
            onChange={(e) => onChange({ ...draft, companyName: e.target.value })}
            placeholder="例：Trustile / 株式会社〇〇"
            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
          />
          {draft.companyEvidence && (
            <p className="text-[10px] text-neutral-400 truncate" title={draft.companyEvidence}>
              根拠: {draft.companyEvidence}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-neutral-600 dark:text-neutral-300">
            役職・肩書
          </label>
          <input
            type="text"
            value={draft.title}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
            placeholder="例：代表取締役 / 代表"
            className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
          />
        </div>
      </div>

      {/* 3. BNIチャプター（全国401公式検索） & カテゴリー */}
      <div className="space-y-2.5 p-3.5 rounded-2xl bg-neutral-50/90 dark:bg-neutral-900/60 border border-apple-border dark:border-apple-darkBorder text-xs">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center space-x-1.5 font-bold text-neutral-700 dark:text-neutral-200 min-w-0">
            <Award className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="truncate">BNIチャプター（401公式）</span>
          </label>
          {needsChapterAttention ? (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold whitespace-nowrap shrink-0">
              未確定・選択可
            </span>
          ) : (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap shrink-0">
              公式照合済み
            </span>
          )}
        </div>

        <BNIChapterPicker
          selectedChapterId={draft.bniChapterId}
          selectedChapterName={draft.bniChapter}
          selectedRegionName={draft.bniRegion}
          needsReview={needsChapterAttention}
          onSelect={(val) => {
            if (!val) {
              onChange({
                ...draft,
                bniChapterId: '',
                bniChapter: '',
                bniRegion: '',
                fieldStatus: { ...draft.fieldStatus, bniChapter: 'missing' },
              });
            } else {
              onChange({
                ...draft,
                bniChapterId: val.chapterId,
                bniChapter: val.chapterName,
                bniRegion: val.regionName,
                fieldStatus: { ...draft.fieldStatus, bniChapter: 'verified' },
              });
            }
          }}
        />

        {draft.bniChapterEvidence && (
          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
            抽出根拠: 「{draft.bniChapterEvidence}」
          </p>
        )}

        <div className="space-y-1 pt-1">
          <label className="block font-semibold text-neutral-600 dark:text-neutral-300">
            BNIカテゴリー・専門分野
          </label>
          <input
            type="text"
            value={draft.bniCategory}
            onChange={(e) => onChange({ ...draft, bniCategory: e.target.value })}
            placeholder="例：オーダースーツ販売 / 司法書士 / Webマーケティング"
            className="w-full px-3 py-2 min-h-[44px] rounded-xl bg-white dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-purple-500/40"
          />
        </div>
      </div>

      {/* 4. 書き言葉要約・約束ToDoプレビュー */}
      <div className="space-y-2.5 text-xs">
        <div className="space-y-1">
          <label className="flex items-center space-x-1.5 font-bold text-neutral-700 dark:text-neutral-200">
            <FileText className="w-3.5 h-3.5 text-apple-blue" />
            <span>ビジネス書き言葉要約（編集可能）</span>
          </label>
          <textarea
            rows={4}
            value={draft.overview}
            onChange={(e) => onChange({ ...draft, overview: e.target.value })}
            className="w-full p-3 rounded-2xl bg-neutral-50 dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7] leading-relaxed focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
          />
        </div>

        {draft.promises.length > 0 && (
          <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200/70 dark:border-blue-900/50 space-y-1.5">
            <div className="flex items-center space-x-1.5 font-bold text-blue-900 dark:text-blue-200">
              <ListChecks className="w-3.5 h-3.5" />
              <span>抽出された次回アクション・約束（{draft.promises.length}件）</span>
            </div>
            <ul className="space-y-1 text-[11px] text-blue-900/90 dark:text-blue-100/90">
              {draft.promises.map((p, idx) => (
                <li key={idx} className="flex items-start space-x-1.5">
                  <span className="font-bold">•</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* フッター操作ボタン */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-apple-border dark:border-apple-darkBorder">
        <button
          type="button"
          onClick={onBack}
          disabled={isCommitting}
          className="px-4 py-2.5 min-h-[44px] rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors disabled:opacity-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>入力に戻る</span>
        </button>

        <button
          type="button"
          disabled={!canConfirm}
          onClick={onConfirm}
          className="px-5 py-2.5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-md flex items-center justify-center space-x-2 transition-all active:scale-[0.98]"
        >
          {isCommitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>確定・クラウド同期中...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>{confirmLabel}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
