import { OFFICIAL_BNI_CHAPTERS, OFFICIAL_BNI_REGIONS } from '../data/bniJapanOfficialData';
import { BNIChapter, BNIRegion } from '../types';

// 音声認識やカタカナ表記ゆれから公式BNIチャプター表記へ正規化するための辞書
const CHAPTER_ALIAS_REPLACEMENTS: Array<[RegExp, string]> = [
  [/^BNI\s*/i, ''],
  [/シャングリア/g, 'シャングリラ'],
  [/インビクタス|イミクタス/g, 'インヴィクタス'],
  [/アルテミス/g, 'ARTEMIS'],
  [/ティフォーネット|ティフォネット|ティーフォーネット|ティフォネ|T4NET|T4ネット|T-?4NET/gi, 'Tifonet'],
  [/インパクト/g, 'IMPACT'],
  [/シナジー/g, 'Synergy'],
  [/トゥモローランド|ツモローランド/g, 'TOMORROWLAND'],
  [/サンダーボルト/g, 'ThunderVolt'],
  [/カミカゼ/g, '神風'],
  [/マジカル/g, 'Magical'],
  [/フォワード/g, 'Forward'],
  [/ビヨンド/g, 'Beyond'],
  [/ソウルフル/g, 'Soulful'],
  [/レヴォ|レボ/g, 'REvo'],
  [/スリーウィン/g, '3Win'],
  [/アンビシャス/g, 'Ambitious'],
  [/アクア/g, 'AQUA'],
  [/バグース/g, 'BAGUS'],
  [/ビーウィズ/g, 'BeWith'],
  [/バーディー/g, 'birdie'],
  [/ブルージャイアント/g, 'BLUE GIANT'],
  [/ボンド/g, 'BOND'],
  [/ボーダレス/g, 'Borderless'],
  [/ブラボー/g, 'BRAVO'],
  [/ブリッジ/g, 'Bridge'],
  [/キャノン|カノン/g, 'CanNon'],
  [/カラフル/g, 'Colorfull'],
  [/ディアー|ディア/g, 'DEER'],
  [/エンパワー/g, 'Empower'],
  [/ファイブスターズ|ファイブスター/g, 'Five-Stars'],
  [/フラッグ/g, 'FLAG'],
  [/フライト/g, 'FLIGHT'],
  [/フォーエッジ/g, 'FourEdge'],
  [/ガイエン/g, 'GaiYen'],
  [/グレイン/g, 'GRAIN'],
  [/ジーティー/g, 'GT'],
  [/ヒカリ/g, 'HIKARI'],
  [/レイク/g, 'Lake'],
  [/レオ/g, 'LEO'],
  [/リンクス/g, 'Links'],
  [/マーベラス/g, 'Marvellous'],
  [/マウンテンピーク/g, 'Mountain Peak'],
  [/ネクストネオ/g, 'Next Neo'],
  [/パラダイムシフト/g, 'ParadigmShift'],
  [/リアライズ/g, 'REALIZE'],
  [/サクラ/g, 'SAKURA'],
  [/シード/g, 'SEED'],
  [/スマイル/g, 'Smile'],
  [/ストロング/g, 'Strong'],
  [/スバル/g, 'SUBARU'],
  [/タカミ/g, 'TAKAMI'],
  [/タクミ/g, 'TAKUMI'],
  [/ユニティー|ユニティ/g, 'UNiTY'],
  [/ウィービリーブ/g, 'We Believe'],
  [/ディライト|リライト/g, 'ディライト'],
  [/満腹/g, '満福'],
  [/こころざし/g, '志'],
  [/ラインダース|マインダーズ|ライナッツ|ナインダーズ/g, 'ナインダーツ'],
  [/ダンジリ|ダンジェリ|ランジニ/g, 'だんじり'],
];

const KANA_DIGRAPHS: Record<string, string> = {
  ティ: 'ti', ディ: 'di', フィ: 'fi', フェ: 'fe', フォ: 'fo', ファ: 'fa',
  ウィ: 'wi', ウェ: 'we', ウォ: 'wo', ヴァ: 'va', ヴィ: 'vi', ヴ: 'vu', ヴェ: 've', ヴォ: 'vo',
  チェ: 'che', シェ: 'she', ジェ: 'je', ツァ: 'tsa', ツィ: 'tsi', ツェ: 'tse', ツォ: 'tso',
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo', シャ: 'sha', シュ: 'shu', ショ: 'sho',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo', ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo', ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo', ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo', トゥ: 'tu', ドゥ: 'du',
};

const KANA_MONOGRAPHS: Record<string, string> = {
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'o', ン: 'n',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o', ッ: '', ー: '',
};

/**
 * カタカナ・ひらがな・英数字チャプター名を共通の音韻ローマ字キーへ正規化
 * 例: 「ティフォーネット」→ "tifonet", 「T4NET」→ "tifonet", 「Tifonet」→ "tifonet"
 */
export function toPhoneticChapterKey(input: string): string {
  if (!input) return '';
  // ひらがなをカタカナへ統一
  const kata = input
    .replace(/チャプター$/i, '')
    .replace(/[\u3041-\u3096]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[・\-\s　_'’,.()（）「」『』]/g, '')
    .trim();

  // 数字の英語読み展開（T4NET -> TfoNET, 3Win -> suriwin 等）
  const digitExpanded = kata
    .replace(/([A-Za-zァ-ヶ])4([A-Za-zァ-ヶ])/gi, '$1fo$2')
    .replace(/^4([A-Za-zァ-ヶ])/gi, 'fo$1');

  let out = '';
  for (let i = 0; i < digitExpanded.length; i++) {
    const pair = digitExpanded.slice(i, i + 2);
    if (KANA_DIGRAPHS[pair]) {
      out += KANA_DIGRAPHS[pair];
      i++;
      continue;
    }
    const ch = digitExpanded[i];
    if (KANA_MONOGRAPHS[ch] !== undefined) {
      out += KANA_MONOGRAPHS[ch];
    } else {
      out += ch.toLowerCase();
    }
  }

  // 日本語カタカナ英語と実英字スペルの音韻ゆれを吸収
  return out
    .replace(/ph/g, 'f')
    .replace(/th/g, 's')
    .replace(/v/g, 'b')
    .replace(/l/g, 'r')
    .replace(/ck/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/sh/g, 's')
    .replace(/ch/g, 't')
    .replace(/ou|oo|oh/g, 'o')
    .replace(/ee|ea/g, 'i')
    .replace(/ai|ay/g, 'e')
    .replace(/([a-z])\1+/g, '$1')
    // カタカナ英語末尾の挿入母音（-to -> -t, -do -> -d, -su -> -s, -ku -> -k, -ru -> -r）を統一
    .replace(/([tdskrmnfpbgz])[uo]$/g, '$1')
    .replace(/([tdskrmnfpbgz])u(?=[tdskrmnfpbgz])/g, '$1');
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function phoneticSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 3) return 0;
  const dist = levenshteinDistance(a, b);
  return 1 - dist / maxLen;
}

export function normalizeChapterKeyword(raw: string): string {
  let out = raw || '';
  for (const [re, rep] of CHAPTER_ALIAS_REPLACEMENTS) {
    out = out.replace(re, rep);
  }
  return out.trim();
}

export function matchOfficialBNIRegion(searchText: string): BNIRegion | undefined {
  if (!searchText || !searchText.trim()) return undefined;
  const sortedRegions = [...OFFICIAL_BNI_REGIONS].sort((a, b) => {
    const aBare = a.region_name.replace(/\s*\(.*?\)/, '').replace(/リージョン$/, '');
    const bBare = b.region_name.replace(/\s*\(.*?\)/, '').replace(/リージョン$/, '');
    return bBare.length - aBare.length;
  });

  // 1. 公式リージョン名での直接一致
  for (const r of sortedRegions) {
    const regBare = r.region_name.replace(/\s*\(.*?\)/, '').replace(/リージョン$/, '').trim();
    if (regBare.length >= 2 && searchText.includes(regBare)) {
      return r;
    }
  }

  // 2. 都道府県・主要都市キーワードからのフォールバック推定
  const cityToRegionId: Array<[RegExp, string]> = [
    [/名古屋|愛知/, 'reg-nagoya-central'],
    [/横浜|神奈川/, 'reg-yokohama-central'],
    [/大阪北東/, 'reg-osaka-ne'],
    [/大阪東/, 'reg-osaka-e'],
    [/大阪北|大阪シティNorth/i, 'reg-osaka-n'],
    [/大阪/, 'reg-osaka-c'],
    [/京都/, 'reg-kyoto'],
    [/神戸|兵庫/, 'reg-kobe-central'],
    [/姫路/, 'reg-himeji'],
    [/滋賀/, 'reg-shiga-west'],
    [/奈良/, 'reg-nara-city-kyoto-south'],
    [/東京N\.?E|東京北東/i, 'reg-tokyo-ne-n-e'],
    [/東京MS|エムエス/i, 'reg-tokyo-ms-ms'],
    [/東京BC|ビーシー/i, 'reg-tokyo-bc-bc'],
    [/渋谷/, 'reg-tokyo-shibuya'],
    [/新宿/, 'reg-tokyo-shinjuku'],
    [/千代田/, 'reg-tokyo-chiyoda'],
    [/墨田/, 'reg-tokyo-sumida'],
    [/多摩/, 'reg-tama-east'],
    [/東京/, 'reg-tokyo-minato-chuo'],
    [/千葉/, 'reg-chiba-central'],
    [/埼玉|さいたま/, 'reg-saitama-central'],
    [/福岡|博多/, 'reg-fukuoka-hakata'],
    [/北九州/, 'reg-kitakyushu-east'],
    [/札幌|北海道/, 'reg-hokkaido'],
  ];
  for (const [re, regId] of cityToRegionId) {
    if (re.test(searchText)) {
      const hit = OFFICIAL_BNI_REGIONS.find(r => r.id === regId);
      if (hit) return hit;
    }
  }
  for (const r of OFFICIAL_BNI_REGIONS) {
    const prefBare = r.prefecture.replace(/[都道府県]$/, '');
    if (prefBare.length >= 2 && searchText.includes(prefBare)) {
      return r;
    }
  }
  return undefined;
}

const PRECOMPUTED_CHAPTER_INDEX = OFFICIAL_BNI_CHAPTERS.map(ch => {
  const bare = ch.chapter_name.replace(/チャプター$/, '').trim();
  const region = OFFICIAL_BNI_REGIONS.find(r => r.id === ch.region_id);
  return {
    chapter: ch,
    region,
    bare,
    bareLower: bare.toLowerCase(),
    phoneticKey: toPhoneticChapterKey(bare),
    isAscii: /^[A-Za-z0-9\s\-&+!.'’]+$/.test(bare),
  };
});

export interface ResolvedBNIChapterResult {
  chapter?: BNIChapter;
  region?: BNIRegion;
  normalizedRaw: string;
  matchMethod: 'id' | 'exact' | 'substring' | 'phonetic' | 'none';
}

/**
 * 全国401公式BNIチャプター＋53リージョンに対する高精度リゾルバ
 * （ID一致 → エイリアス・完全/部分一致 → カタカナ⇔英語音韻ファジー一致）
 */
export function resolveOfficialBNIChapter(
  chapterKeywordOrId: string,
  regionHint?: string
): ResolvedBNIChapterResult {
  const normalizedRaw = normalizeChapterKeyword(chapterKeywordOrId);
  const combinedRegSearch = `${regionHint || ''} ${normalizedRaw}`;
  const hintedReg = matchOfficialBNIRegion(combinedRegSearch);

  if (!normalizedRaw) {
    return { region: hintedReg, normalizedRaw: '', matchMethod: 'none' };
  }

  // 1. ID完全一致
  const byId = OFFICIAL_BNI_CHAPTERS.find(c => c.id === chapterKeywordOrId);
  if (byId) {
    return {
      chapter: byId,
      region: OFFICIAL_BNI_REGIONS.find(r => r.id === byId.region_id) || hintedReg,
      normalizedRaw,
      matchMethod: 'id',
    };
  }

  // 2. 公式401チャプターとの完全一致・部分一致（1文字漢字チャプター「志チャプター」等の完全一致も確実に拾い、長いチャプター名を優先）
  const normalizedLower = normalizedRaw.toLowerCase();
  const normalizedBareLower = normalizedLower.replace(/チャプター$/i, '').trim();
  const exactBareMatches = PRECOMPUTED_CHAPTER_INDEX.filter(
    item =>
      item.bareLower === normalizedBareLower ||
      normalizedLower === item.chapter.chapter_name.toLowerCase() ||
      (item.bare.length === 1 && normalizedLower.includes(`${item.bareLower}チャプター`))
  );
  if (exactBareMatches.length > 0) {
    const pick =
      (hintedReg ? exactBareMatches.find(c => c.chapter.region_id === hintedReg.id) : undefined) ||
      exactBareMatches[0];
    return {
      chapter: pick.chapter,
      region: pick.region || hintedReg,
      normalizedRaw,
      matchMethod: 'exact',
    };
  }

  const sortedByLen = [...PRECOMPUTED_CHAPTER_INDEX].sort((a, b) => b.bare.length - a.bare.length);
  const substringCandidates = sortedByLen.filter(
    item => item.bare.length >= 2 && normalizedLower.includes(item.bareLower)
  );
  if (substringCandidates.length > 0) {
    const pick =
      (hintedReg ? substringCandidates.find(c => c.chapter.region_id === hintedReg.id) : undefined) ||
      substringCandidates[0];
    return {
      chapter: pick.chapter,
      region: pick.region || hintedReg,
      normalizedRaw,
      matchMethod: pick.bareLower === normalizedLower.replace(/チャプター$/, '') ? 'exact' : 'substring',
    };
  }

  // 3. 単語切り出し後の音韻ファジーマッチング（カタカナ表記⇔英字公式スペルを自動解決）
  const bareCandidate = normalizedRaw
    .replace(/チャプター.*$/i, '')
    .split(/[のはがをにへでとからより、。「」『』（）()\s]+/)
    .map(s => s.replace(/^(?:彼|彼女|この人|その人|さっき|先ほど|今日|昨日|面談|所属|登録|修正|変更|BNI)+/i, '').trim())
    .filter(Boolean)
    .pop() || normalizedRaw.replace(/チャプター.*$/i, '').trim();

  const queryPhonetic = toPhoneticChapterKey(bareCandidate);
  if (queryPhonetic.length >= 4 && /^[a-z0-9]+$/.test(queryPhonetic)) {
    let bestScore = 0;
    let bestItem: (typeof PRECOMPUTED_CHAPTER_INDEX)[number] | undefined;

    for (const item of PRECOMPUTED_CHAPTER_INDEX) {
      if (!item.phoneticKey || item.phoneticKey.length < 4 || !/^[a-z0-9]+$/.test(item.phoneticKey)) continue;
      let score = phoneticSimilarity(queryPhonetic, item.phoneticKey);
      if (hintedReg && item.chapter.region_id === hintedReg.id) {
        score += 0.06;
      }
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (bestItem && bestScore >= 0.76) {
      return {
        chapter: bestItem.chapter,
        region: bestItem.region || hintedReg,
        normalizedRaw,
        matchMethod: 'phonetic',
      };
    }
  }

  return {
    region: hintedReg,
    normalizedRaw,
    matchMethod: 'none',
  };
}

/**
 * 文字起こし全文から登場する公式BNIチャプター候補（最大8件）を事前抽出してAI要約プロンプトへ渡す
 */
export function detectOfficialBNIChapterHintsFromText(transcriptText: string): string[] {
  if (!transcriptText) return [];
  const found = new Map<string, string>();
  const normalizedText = normalizeChapterKeyword(transcriptText);
  const lowerText = normalizedText.toLowerCase();

  for (const item of PRECOMPUTED_CHAPTER_INDEX) {
    if (item.bare.length >= 3 && lowerText.includes(item.bareLower)) {
      const regName = item.region?.region_name.replace(/\s*\(.*?\)/, '') || '';
      found.set(item.chapter.id, `${item.chapter.chapter_name}（${regName}）`);
      if (found.size >= 8) break;
    }
  }

  // 「〇〇チャプター」やカタカナ単独言及（例：「ティフォーネット」）の音韻スキャン
  if (found.size < 8) {
    const kataMatches: string[] = transcriptText.match(/[ァ-ヶー]{4,16}/g) || [];
    const engMatches: string[] = transcriptText.match(/[A-Za-z][A-Za-z0-9\-]{3,16}/g) || [];
    const kataTokens = Array.from(new Set<string>([...kataMatches, ...engMatches])).slice(0, 60);
    for (const tok of kataTokens) {
      if (/チャプター|リージョン|カテゴリー|リファラル|オンライン|ミーティング|ビジネス|サービス|コンサル|マーケティング|ブランディング|フランチャイズ|リスキリング|オーダースーツ|リサイクル|プラットフォーム|プレゼン|プロフィール|コミュニケーション|システム|アカウント|スケジュール|アンケート|イベント|グループ|メンバー|パートナー|クライアント|オーナー|サポート|デザイン|プロジェクト/.test(tok)) {
        continue;
      }
      const res = resolveOfficialBNIChapter(tok);
      if (res.chapter && res.matchMethod !== 'none' && !found.has(res.chapter.id)) {
        const regName = res.region?.region_name.replace(/\s*\(.*?\)/, '') || '';
        found.set(res.chapter.id, `${res.chapter.chapter_name}（${regName}）`);
        if (found.size >= 8) break;
      }
    }
  }

  return Array.from(found.values());
}

export interface OfficialChapterSearchItem {
  chapter: BNIChapter;
  region?: BNIRegion;
  regionShortName: string;
}

/**
 * 全国401公式BNIチャプター＋53リージョンを漢字・カタカナ・ローマ字・音韻・リージョン名で高速インクリメンタル検索
 */
export function searchOfficialBNIChapters(
  query: string,
  limit = 20
): OfficialChapterSearchItem[] {
  const raw = (query || '').trim();
  if (!raw) {
    return PRECOMPUTED_CHAPTER_INDEX.slice(0, limit).map(item => ({
      chapter: item.chapter,
      region: item.region,
      regionShortName: item.region?.region_name.replace(/\s*\(.*?\)/, '') || '',
    }));
  }

  const normalized = normalizeChapterKeyword(raw);
  const qLower = raw.toLowerCase().replace(/チャプター$/i, '').trim();
  const normLower = normalized.toLowerCase().replace(/チャプター$/i, '').trim();
  const qPhonetic = toPhoneticChapterKey(normalized);

  const scored: Array<{ item: (typeof PRECOMPUTED_CHAPTER_INDEX)[number]; score: number }> = [];
  for (const item of PRECOMPUTED_CHAPTER_INDEX) {
    const regName = item.region?.region_name || '';
    const regLower = regName.toLowerCase();
    const pref = item.region?.prefecture || '';

    let score = 0;
    if (item.bareLower === qLower || item.bareLower === normLower) {
      score = 100;
    } else if (item.bareLower.startsWith(qLower) || (normLower && item.bareLower.startsWith(normLower))) {
      score = 88;
    } else if (item.bareLower.includes(qLower) || (normLower && item.bareLower.includes(normLower))) {
      score = 78;
    } else if (regLower.includes(qLower) || (pref && pref.includes(raw))) {
      score = 65;
    } else if (qPhonetic.length >= 2 && item.phoneticKey) {
      if (item.phoneticKey === qPhonetic) {
        score = 92;
      } else if (item.phoneticKey.startsWith(qPhonetic)) {
        score = 80;
      } else if (item.phoneticKey.includes(qPhonetic)) {
        score = 70;
      } else if (qPhonetic.length >= 4) {
        const sim = phoneticSimilarity(qPhonetic, item.phoneticKey);
        if (sim >= 0.68) {
          score = Math.round(sim * 68);
        }
      }
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.bare.length - b.item.bare.length);
  return scored.slice(0, limit).map(({ item }) => ({
    chapter: item.chapter,
    region: item.region,
    regionShortName: item.region?.region_name.replace(/\s*\(.*?\)/, '') || '',
  }));
}
