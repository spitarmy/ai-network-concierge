import { resolveOfficialBNIChapter } from './bniChapterResolver';

export type FieldVerificationStatus = 'verified' | 'needs_review' | 'missing';

export interface RawAISummaryInput {
  realName?: string;
  phoneticName?: string;
  companyName?: string;
  companyEvidence?: string;
  companyConfidence?: number;
  title?: string;
  bniRegion?: string;
  bniChapter?: string;
  bniChapterEvidence?: string;
  bniChapterConfidence?: number;
  bniChapterNeedsReview?: boolean;
  bniCategory?: string;
  overview?: string;
  topic?: string;
  promises?: string[];
  serviceTitle?: string;
  specialties?: string;
  targetClients?: string;
  personalNotes?: string;
  relationships?: Array<{
    personName?: string;
    subtitle?: string;
    relationshipType?: string;
    evidence?: string;
  }>;
}

export interface AuditedSummaryResult {
  cleaned: {
    realName: string;
    phoneticName: string;
    companyName: string;
    companyEvidence: string;
    title: string;
    bniRegion: string;
    bniChapter: string;
    bniChapterId: string;
    bniChapterEvidence: string;
    bniCategory: string;
    overview: string;
    topic: string;
    promises: string[];
    serviceTitle: string;
    specialties: string;
    targetClients: string;
    personalNotes: string;
    relationships: Array<{
      personName: string;
      subtitle: string;
      relationshipType: string;
      evidence: string;
    }>;
  };
  fieldStatus: {
    name: FieldVerificationStatus;
    company: FieldVerificationStatus;
    bniChapter: FieldVerificationStatus;
    category: FieldVerificationStatus;
  };
  warnings: string[];
  hadColloquialCleaned: boolean;
}

const PURE_BACKCHANNEL_RE =
  /^(?:はい|ええ|ああ|あー|あ|うん|ううん|おお|おー|おつ|へえ|ほええ|なるほど|なるほどです|なるほどなるほど|そうですね|そうなんですね|そうそう|そうっすね|はいはい|はいはいはい|うんうん|うんうんうん|ええと|えっと|あのー?|すみません|すいません|ありがとうございます|ありがとうございました|よろしくお願いします|よろしくお願いいたします|お世話になります|お世話になってます|承知しました|分かりました|わかりました|オッケーです|大丈夫です|全然大丈夫です|確かに|たしかに|いいですね|いいっすね|すごいですね|そうです|です|はいありがとう|いえいえ)+[。、！!？?\s　]*$/;

const TIMESTAMP_LINE_RE = /^\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(\s*-->.*)?$/;

/**
 * 1時間の面談文字起こし（3〜5万文字）からタイムスタンプ行と相槌だけのターンを除去し、
 * 同一話者の連続発言をまとめることで、トークン量を約30〜40%圧縮する。
 */
export function compressTranscriptForAI(rawText: string): string {
  if (!rawText || !rawText.trim()) return '';
  const blocks: Array<{ speaker: string; lines: string[] }> = [];
  let currentSpeaker = '';

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (TIMESTAMP_LINE_RE.test(line) || /^WEBVTT$/i.test(line) || /^\d+$/.test(line)) {
      continue;
    }

    // Zoom話者ヘッダー行（例: "4/勝賀野 太郎/残置物撤去", "Trustile_KANAI", "K Kawasaki", "安達直人"）
    const isSpeakerHeader =
      line.length <= 42 &&
      !/[。、！？!?]$/.test(line) &&
      !/(?:です|ます|した|けど|から|ので|ている|ています|ません|ない)$/.test(line) &&
      (line.includes('/') ||
        line.includes('／') ||
        /^[A-Za-z0-9._\-\s]{2,28}$/.test(line) ||
        /^[一-龯ぁ-んァ-ヶー]{2,10}(?:[\s　][一-龯ぁ-んァ-ヶー]{1,10})?$/.test(line));

    if (isSpeakerHeader) {
      currentSpeaker = line.replace(/\s+/g, ' ').trim();
      continue;
    }

    // インライン話者表記 "太郎: こんにちは" の分離
    const inlineSpeakerMatch = line.match(/^([^:：。、！？!?]{1,28})[:：]\s*(.+)$/);
    let speakerForLine = currentSpeaker;
    let body = line;
    if (inlineSpeakerMatch && !/^https?$/i.test(inlineSpeakerMatch[1].trim())) {
      speakerForLine = inlineSpeakerMatch[1].trim();
      body = inlineSpeakerMatch[2].trim();
    }

    if (!body || PURE_BACKCHANNEL_RE.test(body)) {
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (last && last.speaker === speakerForLine && last.lines.join('').length < 600) {
      last.lines.push(body);
    } else {
      blocks.push({ speaker: speakerForLine, lines: [body] });
    }
  }

  return blocks
    .map(b => (b.speaker ? `${b.speaker}: ${b.lines.join(' ')}` : b.lines.join(' ')))
    .join('\n');
}

const COLLOQUIAL_PATTERNS = [
  /[？?]/,
  /(?:なんですけど|んですけど|んすよ|んすか|っすよ|っすね|っすか|っす[。、\n]|ですかね|ですよね|じゃないですか|じゃないんだけど|って形|してるん|やってるん|言われたんですよ|させてください|喋っとった|とったんすよ)/,
  /(?:やし|やな|やね|やから|やけど|やけん|だけん|じゃけん|じゃけえ|じゃろ|だもんで|やもんで|だべ|っしょ|だちゃ|やちゃ|ばい|たい|っちゃ|とよ|なんよ)(?=[。、\n]|$)/,
  /^(?:[一-龯ぁ-んァ-ヶA-Za-z0-9_\s]{1,16})[:：]\s*(?:はい|ええ|あ、|えー|ちょっと|そう)/m,
];

export function isColloquialOrDialogue(text: string): boolean {
  if (!text || !text.trim()) return false;
  return COLLOQUIAL_PATTERNS.some(re => re.test(text));
}

/**
 * 書き言葉・ビジネス議事録品質ゲート：口語・方言・疑問符・話者コロン・雑談メタ導入を除去
 */
export function cleanBusinessText(val?: string): string {
  if (!val || typeof val !== 'string') return '';
  return val
    .replace(/この会議は、?[^。]*を目的(?:として|に)行われた。?\s*/g, '')
    .replace(/冒頭では[^。]*(?:インフルエンザ|風邪|体調を崩し|寝起き|二日酔い)[^。]*。?\s*/g, '')
    .replace(/ラズベリー(?=(?:チャプター|での交流会|の交流会))/g, 'ジャズベリー')
    .replace(/(?:^|(?<=[。！？!?\n]\s*))(?:[一-龯ぁ-んァ-ヶA-Za-z0-9_\s]{1,16})[:：]\s*(?=[「『]?[^：\n])/gm, m =>
      /^(?:【|・|■|目的|概要|内容|強み|特徴|料金|価格|課題|対象|実績|紹介|次回|約束|拠点|出身|趣味|補足|備考|活動拠点|勝賀野|.+様から|.+様へ)/.test(m)
        ? m
        : ''
    )
    .replace(/(?:なんですけども?|なんですけれども?|んですけども?|んですけれども?)(?=[。、？?!！\n]|$)/g, '')
    .replace(/(?:ですね|ですよね|ですよ|ですかね|んです|んすよ|んすか|っすよ|っすね|っすか|っす)(?=[。、？?!！\n]|$)/g, '')
    .replace(/(?:ますね|ますよね|ますよ)(?=[。、？?!！\n]|$)/g, 'ます')
    .replace(/(?:ましたね|ましたよ)(?=[。、？?!！\n]|$)/g, 'ました')
    .replace(/(?:やし|やな|やね|やから|やけど|やけん|だけん|じゃけん|じゃけえ|じゃろ|だもんで|やもんで|だべ|っしょ|だちゃ|やちゃ|ばい|たい|っちゃ|とよ|なんよ)(?=[。、？?!！\n]|$)/g, '')
    .replace(/してはる|しはる|してみえる|しとる|やっとる|しよる/g, 'している')
    .replace(/やってる(?=[。、？?!！\n]|$)/g, '行っている')
    .replace(/かなと思います/g, '方針')
    .replace(/じゃないんだけど|じゃないですか/g, '')
    .replace(/またご紹介させてください/g, '相互紹介を進める')
    .replace(/[？?]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isBogusPersonName(name: string): boolean {
  const s = (name || '').trim();
  if (!s || s.length < 2) return true;
  if (/^(?:録音から自動解析|面談のお相手|相手未特定|ゲスト|ホスト|自分|相手|不明|未登録|全然大丈夫|大丈夫|お世話になります|ありがとう|こんにちは|はじめまして)/.test(s)) {
    return true;
  }
  if (/チャプター|リージョン|株式会社|合同会社|一般社団法人|残置物|遺品整理/.test(s)) {
    return true;
  }
  return false;
}

export function isRomanizedOrHandleName(name: string): boolean {
  const s = (name || '').trim();
  if (!s) return false;
  // 日本語（漢字・ひらがな・カタカナ）を一切含まない英数字・記号のみの名前（例: "AKINO ANJI", "Trustile_KANAI", "K Kawasaki"）
  if (!/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(s)) {
    return true;
  }
  // 先頭がイニシャル1文字または英字ハンドル混在（例: "high野"）
  if (/^[A-Za-z]+[\u4E00-\u9FFF]/.test(s) || /[_\d/]/.test(s)) {
    return true;
  }
  return false;
}

export function isBogusCompanyName(company: string): boolean {
  const s = (company || '').trim();
  if (!s || s.length < 2) return true;
  if (
    /^(?:合同会社レベル|株式会社設立|法人設立|個人事業主|フリーランス|会社|自社|弊社|御社|うち|そちら|未定|不明|なし|無し|特になし)$/.test(s) ||
    /(?:レベル|みたい|みたいな|っていう|という|の方|のこと|予定|検討中|立ち上げ|作ろう|したい|しよう)$/.test(s)
  ) {
    return true;
  }
  return false;
}

export function hasSameChapterConfirmation(evidenceText: string): boolean {
  if (!evidenceText) return false;
  return /(?:同じチャプター|同チャプター|一緒のチャプター|同じだんじり|だんじり同士|同じところ|うちも|僕も|私も|同所属)/.test(
    evidenceText
  );
}

/**
 * AI要約JSONに対して厳格な品質ゲート・ホストチャプター混入防止・401公式チャプター照合を実行
 */
export function auditMeetingSummaryQuality(
  summary: RawAISummaryInput,
  ownerProfile?: {
    owner_name?: string;
    company_name?: string;
    bni_chapter_name?: string;
  }
): AuditedSummaryResult {
  const warnings: string[] = [];
  let hadColloquialCleaned = false;

  const ownerNameKey = (ownerProfile?.owner_name || '勝賀野').replace(/\s+/g, '');
  const ownerSurname = ownerNameKey.slice(0, Math.min(3, ownerNameKey.length));
  const ownerCompKey = (ownerProfile?.company_name || 'ゼノベイト').replace(/^(?:株式会社|合同会社)/, '').trim();
  const ownerChapterBare = (ownerProfile?.bni_chapter_name || 'だんじりチャプター')
    .replace(/チャプター$/i, '')
    .trim();

  const cleanWithTrack = (raw?: string): string => {
    const src = typeof raw === 'string' ? raw : '';
    if (isColloquialOrDialogue(src)) {
      hadColloquialCleaned = true;
    }
    return cleanBusinessText(src);
  };

  // 1. 氏名チェック
  let realName = (summary.realName || '').replace(/[\s　]*(?:様|さん|氏)+$/g, '').trim();
  if (
    isBogusPersonName(realName) ||
    (ownerSurname && realName.replace(/\s+/g, '').includes(ownerSurname)) ||
    /生姜野|勝賀野/.test(realName)
  ) {
    if (realName) {
      warnings.push(`氏名「${realName}」が不正またはホスト本人名と重複したためクリアしました`);
    }
    realName = '';
  }

  let nameStatus: FieldVerificationStatus = 'verified';
  if (!realName) {
    nameStatus = 'missing';
    warnings.push('お相手の氏名が自動特定できませんでした。保存前にご入力ください');
  } else if (isRomanizedOrHandleName(realName)) {
    nameStatus = 'needs_review';
    warnings.push(`氏名「${realName}」がローマ字/ハンドル表記です。漢字氏名への修正を推奨します`);
  }

  // 2. 会社名チェック
  let companyName = cleanWithTrack(summary.companyName);
  const companyEvidence = (summary.companyEvidence || '').trim();
  if (companyName) {
    if (
      isBogusCompanyName(companyName) ||
      /ゼノベイト|ZENNOBATE/i.test(companyName) ||
      (ownerCompKey.length >= 3 && companyName.includes(ownerCompKey))
    ) {
      warnings.push(`会社名「${companyName}」は一般表現または自社名のため除外しました`);
      companyName = '';
    }
  }
  const companyStatus: FieldVerificationStatus = !companyName
    ? 'missing'
    : summary.companyConfidence !== undefined && summary.companyConfidence < 0.7
      ? 'needs_review'
      : 'verified';

  // 3. BNIチャプター証拠チェック & ホストチャプター誤割当ガード & 401公式照合
  let bniChapter = (summary.bniChapter || '').trim();
  let bniRegion = (summary.bniRegion || '').trim();
  let bniChapterId = '';
  const bniChapterEvidence = (summary.bniChapterEvidence || '').trim();
  let bniChapterStatus: FieldVerificationStatus = 'missing';

  if (bniChapter) {
    const noEvidenceExplicit = /^(?:なし|無し|不明|未言及|該当なし|none|-)$/i.test(bniChapterEvidence);
    const lowConfidence =
      summary.bniChapterConfidence !== undefined && summary.bniChapterConfidence < 0.72;
    const isGenericChapterWord = /^(?:違う|ちがう|他の|別の|同じ|前の|元の|新しい|うちの|自|不明|未所属)チャプター?$/.test(
      bniChapter
    );

    if (isGenericChapterWord || noEvidenceExplicit || lowConfidence || summary.bniChapterNeedsReview) {
      warnings.push(
        `BNIチャプター「${bniChapter}」は会話内の確証が低いため自動確定を保留しました（下の検索から選択できます）`
      );
      bniChapter = '';
      bniRegion = '';
      bniChapterStatus = 'needs_review';
    } else {
      const resolved = resolveOfficialBNIChapter(bniChapter, bniRegion);
      const resolvedName = resolved.chapter?.chapter_name || bniChapter;
      const resolvedBare = resolvedName.replace(/チャプター$/i, '').trim();

      // ホスト自身のチャプター混入ガード（例: 勝賀野様の「だんじりチャプター」を根拠なくお相手に割当するのを絶対阻止）
      if (
        ownerChapterBare &&
        resolvedBare === ownerChapterBare &&
        !hasSameChapterConfirmation(bniChapterEvidence)
      ) {
        warnings.push(
          `ホスト自身の「${ownerChapterBare}チャプター」が混入しかけたため自動ブロックしました（同チャプター所属の明示発言なし）`
        );
        bniChapter = '';
        bniRegion = '';
        bniChapterStatus = 'needs_review';
      } else if (resolved.chapter) {
        bniChapter = resolved.chapter.chapter_name;
        bniChapterId = resolved.chapter.id;
        bniRegion = resolved.region?.region_name || bniRegion;
        bniChapterStatus = 'verified';
      } else {
        // 公式401に未一致 → 未検証として警告
        warnings.push(
          `「${bniChapter}」は全国401公式BNIチャプターに一致しませんでした。候補から選択してください`
        );
        bniChapterStatus = 'needs_review';
      }
    }
  } else {
    bniChapterStatus = summary.bniChapterNeedsReview ? 'needs_review' : 'missing';
  }

  // 4. カテゴリー・要約・約束の書き言葉クリーニング
  let bniCategory = cleanWithTrack(summary.bniCategory);
  if (
    !bniCategory ||
    bniCategory === '専門カテゴリー' ||
    /^(?:ない|なし|無し|不明|ライバーじゃない|じゃない)$/.test(bniCategory) ||
    /じゃない/.test(bniCategory)
  ) {
    bniCategory = '';
  }
  const categoryStatus: FieldVerificationStatus = bniCategory ? 'verified' : 'missing';

  const overview = cleanWithTrack(summary.overview);
  const topic = cleanWithTrack(summary.topic);
  const serviceTitle = cleanWithTrack(summary.serviceTitle);
  const specialties = cleanWithTrack(summary.specialties);
  const targetClients = cleanWithTrack(summary.targetClients);
  const personalNotes = cleanWithTrack(summary.personalNotes);
  const title = cleanWithTrack(summary.title);
  const phoneticName = (summary.phoneticName || '').trim();

  const promises = Array.isArray(summary.promises)
    ? summary.promises
        .map(p => cleanWithTrack(p))
        .filter(p => p.length >= 4 && !/^(?:はい|ええ|ありがとう|よろしく)$/.test(p))
    : [];

  const relationships = Array.isArray(summary.relationships)
    ? summary.relationships
        .map(r => ({
          personName: cleanWithTrack(r?.personName).replace(/[\s　様さん氏]+$/g, ''),
          subtitle: cleanWithTrack(r?.subtitle),
          relationshipType: cleanWithTrack(r?.relationshipType),
          evidence: cleanWithTrack(r?.evidence),
        }))
        .filter(
          r =>
            r.personName.length >= 2 &&
            !isBogusPersonName(r.personName) &&
            !/勝賀野|ゼノベイト|ZENNOBATE/i.test(r.personName)
        )
    : [];

  return {
    cleaned: {
      realName,
      phoneticName,
      companyName,
      companyEvidence,
      title,
      bniRegion,
      bniChapter,
      bniChapterId,
      bniChapterEvidence,
      bniCategory,
      overview,
      topic,
      promises,
      serviceTitle,
      specialties,
      targetClients,
      personalNotes,
      relationships,
    },
    fieldStatus: {
      name: nameStatus,
      company: companyStatus,
      bniChapter: bniChapterStatus,
      category: categoryStatus,
    },
    warnings,
    hadColloquialCleaned,
  };
}
