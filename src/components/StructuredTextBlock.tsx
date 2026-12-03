import React from 'react';

interface StructuredTextBlockProps {
  text?: string | null;
  className?: string;
  bulletColorClass?: string;
  compact?: boolean;
  /** 'promise' を指定すると各項目を番号付きのアクションカードとして強調表示 */
  variant?: 'default' | 'promise' | 'topic';
}

/**
 * 改行なしの長い要約文・メモ・話題・約束テキストを、
 * 読みやすいラベル付きカード・箇条書き・セクション見出し・番号付きリストへ自動整形して表示するコンポーネント
 */
export function splitIntoStructuredLines(raw?: string | null): string[] {
  if (!raw) return [];

  // 「・ラベル: 本文」形式のセクションが複数含まれているか判定
  const hasLabeledSections = /(?:^|[\n。！？!?\s])[・•]\s*[^：:。\n]{2,18}[:：]/.test(raw);

  if (hasLabeledSections) {
    // 「・ラベル:」の直前で強制分割し、ラベルごとのまとまりを崩さず見やすく保持
    const normalizedLabeled = raw
      .replace(/\r\n/g, '\n')
      .replace(/(?!^)(【[^】]+】)/g, '\n$1\n')
      .replace(/(?!^)\s*(?=[・•]\s*[^：:。\n]{2,18}[:：])/g, '\n')
      .replace(/\s+[\/／]\s+/g, '\n');

    return normalizedLabeled
      .split('\n')
      .map(l => l.replace(/^[、,\s]+/, '').trim())
      .filter(l => l && !/^[・•▪▫■◆▲▼\-*]+$/.test(l));
  }

  const normalized = raw
    .replace(/\r\n/g, '\n')
    // 【次回アクション】等の見出しの前に必ず改行を入れる
    .replace(/(?!^)(【[^】]+】)/g, '\n$1\n')
    // 「 / 」「 ／ 」区切り（複数の約束・ToDo連結など）を必ず改行分割
    .replace(/\s+[\/／]\s+/g, '\n')
    // ① ② ③ 等の丸数字の前に改行を入れる
    .replace(/(?!^)\s*([①②③④⑤⑥⑦⑧⑨⑩])/g, '\n$1 ')
    // 「■」「◆」が文中に連続している場合も改行
    .replace(/(?!^)\s*([■◆▲▼])/g, '\n$1 ')
    // 句点「。」の後に改行を入れる（括弧内の句点は除く）
    .replace(/。+(?![）)”」』\n])/g, '。\n');

  const rawLines = normalized
    .split('\n')
    .map(l => l.replace(/^[、,\s]+/, '').trim())
    .filter(l => l && !/^[・•▪▫■◆▲▼\-*]+$/.test(l));

  const result: string[] = [];
  for (const line of rawLines) {
    // 1行が115文字を超えていて「、」が複数ある場合は、中間の読点でさらに読みやすく分割
    if (line.length > 115 && !line.startsWith('【')) {
      const parts = line.split(/(?<=、)(?=.{35,})/);
      if (parts.length >= 2) {
        let buf = '';
        for (const p of parts) {
          if ((buf + p).length > 85 && buf.length >= 25) {
            result.push(buf.trim());
            buf = p;
          } else {
            buf += p;
          }
        }
        if (buf.trim()) result.push(buf.trim());
        continue;
      }
    }
    result.push(line);
  }

  return result;
}

export const StructuredTextBlock: React.FC<StructuredTextBlockProps> = ({
  text,
  className = '',
  bulletColorClass = 'text-apple-blue dark:text-apple-darkBlue',
  compact = false,
  variant = 'default',
}) => {
  const lines = splitIntoStructuredLines(text);
  if (lines.length === 0) return null;

  // 1行のみで短い場合（45文字以下）かつラベル無しはシンプルに表示
  const isSingleShortPlain =
    lines.length === 1 &&
    lines[0].length <= 45 &&
    !/^[・•]?\s*[^：:。\n]{2,18}[:：]/.test(lines[0]);
  if (isSingleShortPlain && variant === 'default') {
    return <p className={`leading-relaxed ${className}`}>{lines[0]}</p>;
  }

  let promiseIdx = 0;

  return (
    <div className={`${compact ? 'space-y-1.5' : 'space-y-2.5'} ${className}`}>
      {lines.map((line, idx) => {
        // 【次回アクション】や ■主力事業 などのセクション見出し行
        if (/^【[^】]+】$/.test(line) || /^[■◆]\s*[^：:。]{2,24}$/.test(line)) {
          return (
            <div
              key={idx}
              className="pt-2 first:pt-0 pb-0.5 font-bold text-xs text-apple-blue dark:text-sky-400 tracking-wide flex items-center gap-1.5"
            >
              <span className="w-1 h-3.5 rounded-full bg-apple-blue dark:bg-sky-400 shrink-0" />
              <span>{line.replace(/^[■◆]\s*/, '')}</span>
            </div>
          );
        }

        // 「・本業および強み：〜」「・加工・技術力：〜」等のラベル付きセクション行
        const cleanedPrefix = line.replace(/^[・•\-*]\s*/, '');
        const labelMatch = cleanedPrefix.match(/^([^：:。\n]{2,18})[:：]\s*(.+)$/);
        if (labelMatch && !/^https?$/i.test(labelMatch[1])) {
          const label = labelMatch[1].trim();
          const body = labelMatch[2].trim();
          // 本文が複数文ある場合は句点で改行してさらに読みやすく表示
          const bodySentences = body
            .split(/(?<=。)(?=.)/)
            .map(s => s.trim())
            .filter(Boolean);

          return (
            <div
              key={idx}
              className={`${
                compact
                  ? 'p-2 rounded-xl'
                  : 'p-3 rounded-2xl'
              } bg-neutral-50/90 dark:bg-neutral-800/50 border border-neutral-200/70 dark:border-neutral-700/50 space-y-1.5`}
            >
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-apple-blue/10 dark:bg-apple-darkBlue/25 text-apple-blue dark:text-sky-300 text-[11px] font-bold tracking-tight">
                  {label}
                </span>
              </div>
              <div className="space-y-1 pl-0.5 text-neutral-700 dark:text-neutral-200 leading-relaxed">
                {bodySentences.map((sent, sIdx) => (
                  <p key={sIdx} className="leading-relaxed">
                    {sent}
                  </p>
                ))}
              </div>
            </div>
          );
        }

        // ① ② ③ などの番号付きアクション行
        const numMatch = line.match(/^([①②③④⑤⑥⑦⑧⑨⑩])\s*(.+)$/);
        if (numMatch) {
          return (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/40 leading-relaxed"
            >
              <span className="font-bold text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <span className="flex-1">{numMatch[2]}</span>
            </div>
          );
        }

        // 「保留中の約束・ToDo」モード時は1件ずつ番号付きタスクカードとして表示
        if (variant === 'promise') {
          promiseIdx += 1;
          return (
            <div
              key={idx}
              className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-800/40 leading-relaxed"
            >
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-white text-[11px] font-bold shrink-0 mt-0.5 shadow-2xs">
                {promiseIdx}
              </span>
              <span className="flex-1 text-neutral-800 dark:text-neutral-100 leading-relaxed">
                {cleanedPrefix}
              </span>
            </div>
          );
        }

        return (
          <div key={idx} className="flex items-start gap-2 leading-relaxed">
            <span className={`font-bold shrink-0 select-none ${bulletColorClass}`}>•</span>
            <span className="flex-1">{cleanedPrefix}</span>
          </div>
        );
      })}
    </div>
  );
};
