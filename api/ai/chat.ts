import type { IncomingMessage } from 'http';

async function getRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === 'GET') {
    const hasServerKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, gemini_configured: hasServerKey }));
    return;
  }

  try {
    const raw = typeof req.body === 'string'
      ? req.body
      : (req.body ? JSON.stringify(req.body) : await getRawBody(req));
    const parsed = raw ? JSON.parse(raw) : {};

    const apiKey = ((process.env.GEMINI_API_KEY || '').trim() || (parsed.apiKey || '').trim());
    if (!apiKey) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        ok: false,
        gemini_configured: false,
        reason: 'missing_api_key',
      }));
      return;
    }

    const mode: string = (parsed.mode || 'chat').trim();

    if (mode === 'summarize_meeting') {
      const rawTranscriptText: string = (parsed.transcriptText || '').trim();
      const preContextNote: string = (parsed.preContextNote || '').trim();
      // タイムスタンプ行・相槌のみのターンを圧縮し同一話者の連続発言をまとめることで、4万文字超の1時間面談でもトークン約30〜40%削減・高速高精度要約を実現
      const pureBackchannelRe =
        /^(?:はい|ええ|ああ|あー|あ|うん|ううん|おお|おー|おつ|へえ|ほええ|なるほど|なるほどです|なるほどなるほど|そうですね|そうなんですね|そうそう|そうっすね|はいはい|はいはいはい|うんうん|うんうんうん|ええと|えっと|あのー?|すみません|すいません|ありがとうございます|ありがとうございました|よろしくお願いします|よろしくお願いいたします|お世話になります|お世話になってます|承知しました|分かりました|わかりました|オッケーです|大丈夫です|全然大丈夫です|確かに|たしかに|いいですね|いいっすね|すごいですね|そうです|です|はいありがとう|いえいえ)+[。、！!？?\s　]*$/;
      const blocks: Array<{ speaker: string; lines: string[] }> = [];
      let lastSpeaker = '';
      for (const rawLine of rawTranscriptText.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/^\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(\s*-->.*)?$/.test(line) || /^WEBVTT$/i.test(line) || /^\d+$/.test(line)) continue;
        const isSpeakerHeader =
          line.length <= 42 &&
          !/[。、！？!?]$/.test(line) &&
          !/(?:です|ます|した|けど|から|ので|ている|ています|ません|ない)$/.test(line) &&
          (line.includes('/') ||
            line.includes('／') ||
            /^[A-Za-z0-9._\-\s]{2,28}$/.test(line) ||
            /^[一-龯ぁ-んァ-ヶー]{2,10}(?:[\s　][一-龯ぁ-んァ-ヶー]{1,10})?$/.test(line));
        if (isSpeakerHeader) {
          lastSpeaker = line.replace(/\s+/g, ' ').trim();
          continue;
        }
        const inlineMatch = line.match(/^([^:：。、！？!?]{1,28})[:：]\s*(.+)$/);
        let speakerForLine = lastSpeaker;
        let body = line;
        if (inlineMatch && !/^https?$/i.test(inlineMatch[1].trim())) {
          speakerForLine = inlineMatch[1].trim();
          body = inlineMatch[2].trim();
        }
        if (!body || pureBackchannelRe.test(body)) continue;
        const prev = blocks[blocks.length - 1];
        if (prev && prev.speaker === speakerForLine && prev.lines.join('').length < 600) {
          prev.lines.push(body);
        } else {
          blocks.push({ speaker: speakerForLine, lines: [body] });
        }
      }
      const joinedCompact = blocks
        .map(b => (b.speaker ? `${b.speaker}: ${b.lines.join(' ')}` : b.lines.join(' ')))
        .join('\n');
      const transcriptText = joinedCompact.length > 60000
        ? `${joinedCompact.slice(0, 25000)}\n...(中略)...\n${joinedCompact.slice(Math.floor(joinedCompact.length / 2) - 10000, Math.floor(joinedCompact.length / 2) + 10000)}\n...(中略)...\n${joinedCompact.slice(-15000)}`
        : joinedCompact;
      const hintName: string = (parsed.participantHint || '').trim();
      const reqTenantId: string = (parsed.tenantId || 'tenant-001').trim();
      const reqOwner = parsed.ownerProfile || {};
      const isMainOwner = reqTenantId === 'tenant-001';
      const ownerDisplayName = isMainOwner
        ? '勝賀野 太郎'
        : (reqOwner.owner_name || (reqTenantId === 'tenant-endo' ? '遠藤' : 'オーナー'));
      const ownerChapterName = isMainOwner
        ? 'だんじりチャプター'
        : (reqOwner.bni_chapter_name || '');
      const ownerChapterBare = ownerChapterName.replace(/チャプター$/i, '').trim();
      const ownerContextDesc = isMainOwner
        ? '株式会社ZENNOBATE（代表：勝賀野 太郎様 / 事業：残置物撤去・遺品整理、桂の総合リサイクルショップRoute Z、祇園のバーRoute Z、AI古物査定ツール「カンテノ」、ラファエル提携ライバー事務所、オーダーメイド腕時計アステラ、若手経営者交流会）'
        : `${ownerDisplayName}様${reqOwner.company_name ? `（${reqOwner.company_name}` : ''}${reqOwner.bni_chapter_name ? `・${reqOwner.bni_chapter_name}` : ''}${reqOwner.specialty_summary ? ` / 専門：${reqOwner.specialty_summary}` : ''}${reqOwner.company_name ? '）' : ''}`;
      const ownerExclusionDesc = isMainOwner
        ? '勝賀野 太郎様（4/勝賀野 太郎/残置物撤去・株式会社ゼノベイト・だんじりチャプター所属）'
        : `${ownerDisplayName}様（ホスト本人${reqOwner.company_name ? `・${reqOwner.company_name}` : ''}${reqOwner.bni_chapter_name ? `・${reqOwner.bni_chapter_name}所属` : ''}）`;
      const officialChapterHints: string[] = Array.isArray(parsed.officialChapterHints)
        ? parsed.officialChapterHints.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 10)
        : [];
      const officialChapterHintsSection = officialChapterHints.length > 0
        ? `\n【この文字起こしから事前検出されたBNI日本公式チャプター候補（お相手の所属チャプターに該当する場合は、勝手なローマ字推測をせず必ずこの公式スペルとリージョン名をそのまま出力すること）】\n- ${officialChapterHints.join('\n- ')}\n`
        : '';
      const preContextSection = preContextNote
        ? `\n【利用者からの事前メモ・LINE案内文（お相手の氏名・会社名・チャプター・カテゴリーの最優先の確定根拠として採用すること）】\n${preContextNote}\n`
        : '';

      const summarizePrompt = `あなたは${ownerContextDesc}専属の最高精度AI議事録・人脈カルテ・相関図要約エンジンです。
以下の1to1面談の文字起こし全文を精読し、口語や相槌（「えー」「あ、」「はい」等の話し言葉の断片）を一切そのまま抜き出すのではなく、第三者視点でプロフェッショナルに構造化・要約したJSONのみを出力してください。${preContextSection}${officialChapterHintsSection}

【絶対厳守ルール】
1. 【会話形式・話し言葉の完全禁止】議事録の生の発言文、会話形式（「A: 〜 / B: 〜」や「『〜』と発言」等のセリフ引用）、相槌、全国の方言・口語表現をそのままコピーして出力することは絶対厳禁です。
   - 出力するすべての項目（overview / topic / promises / serviceTitle / specialties / targetClients / personalNotes）は、100%「第三者視点の客観的なビジネス議事録・書き言葉（だ・である調 または 体言止め）」のみで構成してください。
   - 関西弁（〜やし、〜やな、〜やね、〜やから、〜やけど、〜ねん、〜はる、〜してはる、〜もろて、〜ちゃう、〜あかん、〜ほんま、〜めっちゃ、〜なんぼ 等）
   - 博多・九州方言（〜やけん、〜だけん、〜ばい、〜たい、〜っちゃ、〜とよ、〜ばってん、〜しよる、〜しとる、〜くさ 等）
   - 広島・中国・四国方言（〜じゃけん、〜じゃけえ、〜じゃろ、〜しんさい、〜やき、〜じゃが、〜なんよ 等）
   - 名古屋・東海・三河方言（〜だがや、〜だもんで、〜やもんで、〜じゃんね、〜だら、〜してみえる、〜やっとる 等）
   - 東北・北海道・北陸・沖縄方言（〜だべ、〜っしょ、〜だちゃ、〜やちゃ、〜ながや、〜まっし、〜だすけ、〜わけさ 等）
   - 口語語尾（〜んですけど、〜んすよ、〜っす、〜ですかね、〜ですよね、〜ますよね、〜やってる、〜してるん、〜させてください 等）
   これらと疑問符「？」は1文字たりとも残さず、必ず標準語の書き言葉へ変換してください。
2. ${ownerExclusionDesc}自身のプロフィールとお相手のプロフィールを絶対に混同しないでください。主役はお相手（${hintName || '面談相手'}）です。敬称はすべて「〜様」に統一してください。特に、冒頭でホスト本人が自己紹介した自チャプター名（${ownerChapterName || 'だんじりチャプター'}）を、お相手が「同じチャプター所属」と明確に言っていない限り絶対に bniChapter や overview に誤割当しないでください。
3. お相手の具体的なサービス内容・料金体系・強み・顧客比率・実績数値・所属コミュニティ・紹介してほしいターゲット層・双方で合意した具体的な紹介対象者名（フルネームや特徴）を漏れなく正確に構造化してください。
4. 【証拠必須ルール（チャプター・会社名）】BNIチャプター名および会社名は、事前メモまたは文字起こし内に明確な根拠発言がある場合のみ記載し、その根拠の短い抜粋を必ず bniChapterEvidence / companyEvidence に出力してください。本人の固有チャプター名が会話内に一切出てこない場合は、推測で埋めずに必ず bniChapter: "", bniChapterEvidence: "", bniChapterConfidence: 0 としてください。音声認識誤字（例：「ラズベリー」→「ジャズベリー」、「シャングリア」→「シャングリラ」、「ラインダース/ナインダーズ」→「ナインダーツ」、「ダンジェリ/ランジニ」→「だんじり」、「インビクタス」→「インヴィクタス」、「マジカル」→「Magical」、「アルテミス」→「ARTEMIS」、「ティフォーネット/ティフォネット/T4NET」→「Tifonet」、「インパクト」→「IMPACT」）は必ず公式表記へ補正してください。第三者（友人など）のチャプターを本人の bniChapter に入れてはいけません。また、お相手の「チャプター所属リージョン（例：東京N.E.リージョン）」と「居住地・会社所在地（例：名古屋）」が異なるオンラインチャプターの場合は混同せず区別してください。
5. 【雑談・体調話の完全除外】冒頭のアイスブレイク（インフルエンザや風邪などの体調不良、寝起き、二日酔い、天候、遅刻、「この会議は〜を目的として行われた」等のメタ説明）は、overview・topic・personalNotes・promises のすべてから100%除外してください。
6. 【イニシャル・ローマ字表記の実名解決】Zoom参加者が「K Kawasaki」「Trustile_KANAI」「T. Yamada」などイニシャル・ローマ字・会社名_姓形式で表記されている場合、要約中にアルファベット1文字の呼称を残さず、必ず漢字・カタカナの姓またはフルネーム（例：「川崎景様」「金井様」「山田様」）に解決して記述してください。
7. 【面談終盤の商材・協業話題の網羅】面談の後半・終盤に話された各参加者の本業や、${ownerDisplayName}様の商材（例：オーダーメイド腕時計「アステラ」、AI古物査定「カンテノ」等）とのクロスセル・協業話題も漏らさず抽出してください。
8. 文字起こしにない事実や、会話中に登場する第三者（紹介者・知人など）の所属チャプター・会社・役職など、文脈上で確定していない推測情報を勝手に断定して書かないでください。
9. 出力は以下のJSON形式のみとしてください:
{
  "realName": "お相手の氏名（姓 名の間に半角スペース）",
  "phoneticName": "フリガナ（分かる場合のみカタカナ、不明なら空文字）",
  "companyName": "お相手の会社名・屋号・法人名（Zoom話者ラベルが『氏名/会社名』や『会社名_姓』形式なら会社名を抽出。複数あれば併記、不明なら空文字。『合同会社レベル』『株式会社設立』等の一般表現は絶対に会社名にしない）",
  "companyEvidence": "会社名の根拠となった文字起こし・事前メモの短い抜粋（不明なら空文字）",
  "companyConfidence": 0.95,
  "title": "役職（代表取締役、代表理事、代表など）",
  "bniRegion": "BNIリージョン名（例：東京N.E.リージョン、根拠がなければ空文字）",
  "bniChapter": "お相手本人のBNIチャプター名（例：IMPACTチャプター、会話内に根拠がなければ必ず空文字）",
  "bniChapterEvidence": "お相手本人のチャプター所属を示す文字起こし・事前メモの短い抜粋（根拠がなければ必ず空文字）",
  "bniChapterConfidence": 0.95,
  "bniCategory": "BNIカテゴリー・専門分野（例：オーダースーツ販売、不明なら空文字）",
  "overview": "面談全体の3〜5文のプロフェッショナルな書き言葉要約（お相手の所属・専門分野、具体的なサービス強み・料金・実績、${ownerDisplayName}様の事業とのシナジー、合意した次回アクションを網羅）",
  "topic": "お相手の本業・独自サービス強み・実績・料金体系・紹介してほしいターゲット層の構造化要約（必ず書き言葉・体言止めまたは簡潔な議事録調で記述）",
  "promises": [
    "具体的な次回ToDo・約束事項1（誰様から誰様へ、誰・何を紹介・送付・セッティングするか、書き言葉で明記）",
    "具体的な次回ToDo・約束事項2"
  ],
  "serviceTitle": "お相手の主力サービス名（40文字以内・体言止め）",
  "specialties": "具体的な取扱商品・提供サービス・強み・実績の詳細（書き言葉）",
  "targetClients": "お相手が紹介してほしいターゲット層（体言止め）",
  "personalNotes": "出身・居住地・家族構成・ペット・趣味・所属団体（守成クラブ等）・共通の知人など、次回1to1で役立つパーソナル情報（書き言葉）",
  "relationships": [
    {
      "personName": "面談内で言及された紹介元・紹介予定先・協業キーパーソンの氏名（例：杉本 愛）",
      "subtitle": "その人物の専門分野・所属・特徴（例：就労継続支援B型・福祉連携）",
      "relationshipType": "必ず以下のいずれかの接頭辞で始めること：『相手から紹介してもらう（〇〇）』『こちらが紹介・繋ぐ（〇〇）』『紹介元（〇〇）』『協業・同チャプター連携（〇〇）』",
      "evidence": "面談内での具体的な言及・合意内容（書き言葉1文）"
    }
  ]
}`;

      const enforceWrittenStyle = (val?: string): string => {
        if (!val || typeof val !== 'string') return '';
        return val
          .replace(/この会議は、?[^。]*を目的(?:として|に)行われた。?\s*/g, '')
          .replace(/冒頭では[^。]*(?:インフルエンザ|風邪|体調を崩し|寝起き|二日酔い)[^。]*。?\s*/g, '')
          .replace(/ラズベリー(?=(?:チャプター|での交流会|の交流会))/g, 'ジャズベリー')
          .replace(/(?:^|(?<=[。！？!?\n]\s*))(?:[一-龯ぁ-んァ-ヶA-Za-z0-9_\s]{1,16})[:：]\s*(?=[「『]?[^：\n])/gm, (m) =>
            /^(?:【|・|■|目的|概要|内容|強み|特徴|料金|価格|課題|対象|実績|紹介|次回|約束|拠点|出身|趣味|補足|備考|活動拠点|勝賀野|.+様から|.+様へ)/.test(m) ? m : ''
          )
          .replace(/(?:なんですけども?|なんですけれども?|んですけども?|んですけれども?)(?=[。、？?!！\n]|$)/g, '')
          .replace(/(?:ですね|ですよね|ですよ|ですかね|んです|んすよ|んすか|っすよ|っすね|っすか|っす)(?=[。、？?!！\n]|$)/g, '')
          .replace(/(?:ますね|ますよね|ますよ)(?=[。、？?!！\n]|$)/g, 'ます')
          .replace(/(?:ましたね|ましたよ)(?=[。、？?!！\n]|$)/g, 'ました')
          .replace(/(?:やし|やな|やね|やから|やけど|やけん|だけん|じゃけん|じゃけえ|じゃろ|だもんで|やもんで|だべ|っしょ|だちゃ|やちゃ|ばい|たい|っちゃ|とよ|なんよ)(?=[。、？?!！\n]|$)/g, '')
          .replace(/してはる|しはる/g, 'している')
          .replace(/してみえる/g, 'している')
          .replace(/しとる|やっとる|しよる/g, 'している')
          .replace(/やってる(?=[。、？?!！\n]|$)/g, '行っている')
          .replace(/かなと思います/g, '方針')
          .replace(/じゃないんだけど|じゃないですか/g, '')
          .replace(/またご紹介させてください/g, '相互紹介を進める')
          .replace(/[？?]/g, '')
          .trim();
      };

      const modelsToTry = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
      let lastError = '';
      for (const modelName of modelsToTry) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
        let geminiRes: Response;
        try {
          geminiRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(22000) : undefined,
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: summarizePrompt },
                    { text: `【面談文字起こし】\n${transcriptText}` },
                  ],
                },
              ],
              generationConfig: {
                response_mime_type: 'application/json',
                temperature: 0.1,
              },
            }),
          });
        } catch (fetchErr: any) {
          lastError = fetchErr?.message || 'timeout';
          continue;
        }
        if (geminiRes.ok) {
          const data: any = await geminiRes.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const resultJson = JSON.parse(text.trim());
            const qualityWarnings: string[] = [];
            if (modelName.includes('lite')) {
              qualityWarnings.push('軽量モデルへフォールバックしたため、保存前に氏名・チャプターをご確認ください');
            }
            if (typeof resultJson.realName === 'string') {
              resultJson.realName = resultJson.realName.replace(/[\s　]*(?:様|さん|氏)+$/g, '').trim();
              if (/^(?:録音から自動解析|面談のお相手|相手未特定|全然大丈夫|不明)/.test(resultJson.realName)) {
                resultJson.realName = '';
                qualityWarnings.push('お相手の氏名を会話内から特定できませんでした');
              }
            }
            if (typeof resultJson.companyName === 'string') {
              const cn = resultJson.companyName.trim();
              if (/^(?:合同会社レベル|株式会社設立|法人設立|会社|自社|弊社|御社)$/.test(cn) || /(?:レベル|みたい|っていう)$/.test(cn)) {
                resultJson.companyName = '';
                qualityWarnings.push(`会社名候補「${cn}」は一般表現のため自動除外しました`);
              }
            }

            // サーバー側：BNIチャプター証拠必須＆ホストチャプター誤割当防止ガード
            const rawChap = typeof resultJson.bniChapter === 'string' ? resultJson.bniChapter.trim() : '';
            const rawChapEv = typeof resultJson.bniChapterEvidence === 'string' ? resultJson.bniChapterEvidence.trim() : '';
            const chapConf = typeof resultJson.bniChapterConfidence === 'number' ? resultJson.bniChapterConfidence : 0.85;
            const hasSameChapProof =
              /(?:同じチャプター|同チャプター|一緒のチャプター|同じだんじり|だんじり同士|うちも|僕も|私も|同所属)/.test(
                `${rawChapEv} ${preContextNote}`
              );
            const preHasOwnerChap = Boolean(ownerChapterBare && preContextNote.includes(ownerChapterBare));

            if (rawChap) {
              const chapBare = rawChap.replace(/チャプター$/i, '').trim();
              if (
                /^(?:違う|ちがう|他の|別の|同じ|前の|元の|新しい|うちの|自|不明|未所属)$/.test(chapBare) ||
                (!rawChapEv && !preContextNote) ||
                /^(?:なし|無し|不明|未言及|該当なし|none|-)$/i.test(rawChapEv) ||
                chapConf < 0.72
              ) {
                resultJson.bniChapter = '';
                resultJson.bniRegion = '';
                resultJson.bniChapterNeedsReview = true;
                qualityWarnings.push(`チャプター「${rawChap}」の会話内根拠が不足しているため自動確定を保留しました`);
              } else if (ownerChapterBare && chapBare === ownerChapterBare && !hasSameChapProof && !preHasOwnerChap) {
                resultJson.bniChapter = '';
                resultJson.bniRegion = '';
                resultJson.bniChapterNeedsReview = true;
                qualityWarnings.push(`ホスト自身の「${ownerChapterName}」が誤割当されかけたため自動ブロックしました`);
              }
            } else {
              resultJson.bniChapterNeedsReview = true;
            }

            resultJson.overview = enforceWrittenStyle(resultJson.overview);
            resultJson.topic = enforceWrittenStyle(resultJson.topic);
            resultJson.serviceTitle = enforceWrittenStyle(resultJson.serviceTitle);
            resultJson.specialties = enforceWrittenStyle(resultJson.specialties);
            resultJson.targetClients = enforceWrittenStyle(resultJson.targetClients);
            resultJson.personalNotes = enforceWrittenStyle(resultJson.personalNotes);
            if (Array.isArray(resultJson.promises)) {
              resultJson.promises = resultJson.promises.map((p: string) => enforceWrittenStyle(p)).filter(Boolean);
            }
            if (Array.isArray(resultJson.relationships)) {
              resultJson.relationships = resultJson.relationships
                .map((r: any) => ({
                  personName: enforceWrittenStyle(r?.personName),
                  subtitle: enforceWrittenStyle(r?.subtitle),
                  relationshipType: enforceWrittenStyle(r?.relationshipType),
                  evidence: enforceWrittenStyle(r?.evidence),
                }))
                .filter((r: any) => r.personName && r.personName.length >= 2 && !/勝賀野|ゼノベイト|ZENNOBATE/i.test(r.personName));
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
              ok: true,
              gemini_configured: true,
              model: modelName,
              degradedModel: modelName.includes('lite'),
              qualityWarnings,
              summary: resultJson,
            }));
            return;
          }
        } else {
          lastError = await geminiRes.text().catch(() => `HTTP ${geminiRes.status}`);
        }
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, gemini_configured: true, error: lastError }));
      return;
    }

    if (mode === 'card_ocr') {
      const mimeType: string = parsed.mimeType || 'image/webp';
      const base64Data: string = parsed.base64Data || '';
      const cardOcrPrompt = `あなたは高精度な日本語名刺OCR専用エンジンです。
添付された名刺画像に印字されている文字のみを正確に読み取り、以下のJSON形式のみで出力してください。

【絶対厳守ルール（AGENTS.md準拠）】
1. 名刺画像に実際に印字されている文字のみを読み取ってください。Web検索結果や推測を混ぜて架空の会社名・役職・氏名・住所を生成することは厳禁です。
2. 記載がない項目は必ず空文字 "" にしてください。
3. 氏名（person_name）は姓と名の間に半角スペースを入れてください。筆文字や旧字体・異体字がある場合は画像通りに正確に読み取ってください。
4. 電話番号が複数ある場合は携帯電話番号または代表番号を優先して記載してください。

{
  "person_name": "氏名（例：岩根 義行）",
  "phonetic_name": "ふりがな（ローマ字表記やふりがな印字がある場合、または確実な読みをひらがなで記載）",
  "company_name": "会社名・法人名・屋号（複数の法人記載があれば併記）",
  "title": "役職・肩書",
  "phone": "電話番号",
  "email": "メールアドレス",
  "address": "所在地・住所（郵便番号除く、または含む）",
  "website": "WebサイトURL（記載がある場合のみ）",
  "business_summary": "名刺裏面や表面に記載されている事業内容・資格・強み（記載がある場合のみ）",
  "confidence": 0.98
}`;

      const modelsToTry = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
      let lastError = '';
      for (const modelName of modelsToTry) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const geminiRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                  { text: cardOcrPrompt },
                ],
              },
            ],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: 0.1,
            },
          }),
        });
        if (geminiRes.ok) {
          const data: any = await geminiRes.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const resultJson = JSON.parse(text.trim());
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
              ok: true,
              gemini_configured: true,
              model: modelName,
              card: resultJson,
            }));
            return;
          }
        } else {
          lastError = await geminiRes.text().catch(() => `HTTP ${geminiRes.status}`);
        }
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, gemini_configured: true, error: lastError }));
      return;
    }

    if (mode === 'transcribe_audio') {
      const mimeType: string = parsed.mimeType || 'audio/mp4';
      const base64Data: string = parsed.base64Data || '';
      const promptText: string = parsed.promptText || '';
      const modelsToTry = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
      let lastError = '';
      for (const modelName of modelsToTry) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const geminiRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inline_data: { mime_type: mimeType, data: base64Data } },
                  { text: promptText },
                ],
              },
            ],
            generationConfig: {
              response_mime_type: 'application/json',
              temperature: 0.2,
            },
          }),
        });
        if (geminiRes.ok) {
          const data: any = await geminiRes.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const resultJson = JSON.parse(text.trim());
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
              ok: true,
              gemini_configured: true,
              model: modelName,
              result: resultJson,
            }));
            return;
          }
        } else {
          lastError = await geminiRes.text().catch(() => `HTTP ${geminiRes.status}`);
        }
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, gemini_configured: true, error: lastError }));
      return;
    }

    const question: string = (parsed.question || '').trim();
    const contextData = parsed.context || {};
    const ownerInfo = contextData.owner || {};
    const ownerLabel = ownerInfo.name
      ? `${ownerInfo.name}様（${ownerInfo.company || '株式会社ZENNOBATE'}${ownerInfo.bni_chapter ? ` / 自チャプター: ${ownerInfo.bni_region || ''} ${ownerInfo.bni_chapter}` : ' / 自チャプター: 大阪東リージョン だんじりチャプター'}）`
      : '勝賀野 太郎様（株式会社ZENNOBATE / 自チャプター: 大阪東リージョン だんじりチャプター）';

    const systemPrompt = `あなたは${ownerLabel}専属の「AI人脈コンシェルジュ（AI人脈秘書）」です。
以下の【登録済み人脈カルテ・面談要約・確定Factsデータ】を根拠（RAG）として、質問への回答、リファーラル（紹介）候補の提案、およびカルテ・BNIチャプター所属の登録・修正指示の実行を行ってください。

【絶対厳守ルール】
1. 提供されたデータに存在しない人物・事実・スキル・経験を勝手に推測・創作（ハルシネーション）しないでください。
2. 「自チャプター」「同じチャプター」とは、オーナー自身の所属チャプター（${ownerInfo.bni_chapter || 'だんじりチャプター'}）のことです。「自チャプターの人にリファーラルを出したい」等の相談には、登録済みメンバーの中から同チャプター（${ownerInfo.bni_chapter || 'だんじりチャプター'}）所属の人物と、その人物が求めている紹介対象・協業ニーズ、または他チャプターから繋げそうな候補を具体的に提案してください。
3. 該当する人物や事実がデータ内に一切存在しない質問（例：宇宙工学、量子超越性など無関係な分野）には、必ず「登録されたカルテ・面談記録に該当データが存在しないため『不明』です」と誠実に回答し、has_definite_answer を false にしてください。
4. 「〇〇さんを△△リージョンの□□チャプターに登録しなおして」「〇〇さんの会社名を△△に変更して」などの【登録・変更・修正指示】があった場合は、必ず actions 配列に実行コマンドを出力してください（フロントエンド側で即座に実データベースへ書き込まれます）。
5. 回答文（answer）はパッと見てすぐ頭に入るよう、見出し（### 1. 〇〇様）、箇条書き（・）、太字（**重要語句**）を整理して簡潔・明快に記述してください。
6. 出力は必ず以下のJSON形式のみとしてください:
{
  "answer": "勝賀野様への分かりやすい回答または登録完了報告テキスト（箇条書き活用）",
  "matched_person_ids": ["該当する人物IDの配列"],
  "cited_fact_ids": ["根拠となったFactのID配列"],
  "actions": [
    {
      "type": "set_bni_chapter | update_company | update_notes",
      "person_id": "対象人物ID",
      "person_name": "対象人物名",
      "chapter_name": "チャプター名（set_bni_chapter時）",
      "region_name": "リージョン名（set_bni_chapter時）",
      "category": "専門カテゴリー（set_bni_chapter時）",
      "company_name": "会社名（update_company時）",
      "notes_append": "追記メモ（update_notes時）"
    }
  ],
  "confidence": 0.98,
  "has_definite_answer": true
}

【登録済み人脈カルテ・面談要約・確定Factsデータ】
${JSON.stringify(contextData)}`;

    const modelsToTry = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
    let lastError = '';

    for (const modelName of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const geminiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: systemPrompt },
                { text: `【勝賀野様の質問】\n${question}` },
              ],
            },
          ],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1,
          },
        }),
      });

      if (geminiRes.ok) {
        const data: any = await geminiRes.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const resultJson = JSON.parse(text.trim());
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            ok: true,
            gemini_configured: true,
            model: modelName,
            ...resultJson,
          }));
          return;
        }
      } else {
        lastError = await geminiRes.text().catch(() => `HTTP ${geminiRes.status}`);
      }
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      ok: false,
      gemini_configured: true,
      error: lastError || 'Gemini API呼び出しに失敗しました',
    }));
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: err.message || 'Internal Error' }));
  }
}
