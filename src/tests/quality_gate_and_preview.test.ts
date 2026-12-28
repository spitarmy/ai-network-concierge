import { describe, it, expect, beforeEach } from 'vitest';
import {
  compressTranscriptForAI,
  auditMeetingSummaryQuality,
  cleanBusinessText,
  isColloquialOrDialogue,
  isRomanizedOrHandleName,
  isBogusCompanyName,
  isBogusPersonName,
} from '../services/outputQualityGate';
import { searchOfficialBNIChapters } from '../services/bniChapterResolver';
import { store } from '../services/store';

describe('出力品質ゲート & 文字起こしノイズ圧縮（Phase 1）', () => {
  it('タイムスタンプ・相槌のみのターンを圧縮し、連続する同一話者の発言を結合する', () => {
    const rawZoomTranscript = `
WEBVTT

4/勝賀野 太郎/残置物撤去
14:59:41
お世話になります。
Trustile_KANAI
14:59:42
はい。
4/勝賀野 太郎/残置物撤去
14:59:44
大阪東リージョンのだんじりチャプターに所属しています。
Trustile_KANAI
14:59:46
はい。
14:59:47
なるほど。
14:59:48
ええ。
14:59:50
僕は銀座でオーダースーツのお店Trustileを経営しています。
14:59:55
以前は時計の老舗で20年間働いていました。
4/勝賀野 太郎/残置物撤去
15:00:01
そうなんですね。
15:00:03
ありがとうございます。
15:00:05
カスタム腕時計アステラの法人卸しもやっています。
`;
    const compressed = compressTranscriptForAI(rawZoomTranscript);
    expect(compressed.length).toBeLessThan(rawZoomTranscript.length * 0.72);
    expect(compressed).not.toContain('14:59:41');
    expect(compressed).not.toContain('WEBVTT');
    expect(compressed).toContain('Trustile_KANAI: 僕は銀座でオーダースーツのお店Trustileを経営しています。 以前は時計の老舗で20年間働いていました。');
    expect(compressed).toContain('カスタム腕時計アステラ');
  });

  it('口語・方言・疑問符・話者コロン・雑談メタ説明を完全に書き言葉へ浄化する', () => {
    const dirty =
      'この会議は、協業を目的に行われた。冒頭では風邪で喉が潰れている話をした。石川: これバーもリサイクルショップもやってるんですけど、前大学の時に喋っとったんすよ？またご紹介させてください';
    expect(isColloquialOrDialogue(dirty)).toBe(true);

    const cleaned = cleanBusinessText(dirty);
    expect(cleaned).not.toContain('この会議は');
    expect(cleaned).not.toContain('風邪');
    expect(cleaned).not.toContain('石川:');
    expect(cleaned).not.toContain('んですけど');
    expect(cleaned).not.toContain('んすよ');
    expect(cleaned).not.toContain('？');
    expect(cleaned).toContain('相互紹介を進める');
  });

  it('ホスト自身のチャプター（だんじりチャプター）が同チャプター根拠なしで混入した場合を自動ブロックする', () => {
    const audited = auditMeetingSummaryQuality(
      {
        realName: '金井',
        companyName: 'Trustile',
        bniChapter: 'だんじりチャプター',
        bniChapterEvidence: 'ホストが冒頭でだんじりチャプター所属と自己紹介した',
        bniChapterConfidence: 0.9,
        bniCategory: 'オーダースーツ販売',
        overview: '銀座でオーダースーツ店を経営する金井様との1to1面談。',
      },
      {
        owner_name: '勝賀野 太郎',
        company_name: '株式会社ZENNOBATE',
        bni_chapter_name: 'だんじりチャプター',
      }
    );

    expect(audited.cleaned.bniChapter).toBe('');
    expect(audited.cleaned.bniChapterId).toBe('');
    expect(audited.fieldStatus.bniChapter).toBe('needs_review');
    expect(audited.warnings.some(w => w.includes('自動ブロック'))).toBe(true);
  });

  it('同チャプター所属の明確な根拠がある場合はだんじりチャプターを正しく確定する（川崎景様・三島様ケース）', () => {
    const audited = auditMeetingSummaryQuality(
      {
        realName: '川崎 景',
        companyName: 'オーダースーツ事業',
        bniChapter: 'だんじりチャプター',
        bniChapterEvidence: '勝賀野さんと同じチャプターのだんじりチャプターで活動している',
        bniChapterConfidence: 0.98,
        bniCategory: 'オーダースーツ',
        overview: '同チャプターの川崎様と卸戦略を協議。',
      },
      {
        owner_name: '勝賀野 太郎',
        company_name: '株式会社ZENNOBATE',
        bni_chapter_name: 'だんじりチャプター',
      }
    );

    expect(audited.cleaned.bniChapter).toBe('だんじりチャプター');
    expect(audited.cleaned.bniChapterId).toBe('chap-osaka-danjiri');
    expect(audited.fieldStatus.bniChapter).toBe('verified');
  });

  it('過去の主要誤登録パターン（合同会社レベル / 録音から自動解析 / ローマ字名 / 401公式表記ゆれ）を正確に処理する', () => {
    expect(isBogusCompanyName('合同会社レベル')).toBe(true);
    expect(isBogusCompanyName('株式会社設立')).toBe(true);
    expect(isBogusCompanyName('Enter Japan')).toBe(false);
    expect(isBogusCompanyName('株式会社アスタクト')).toBe(false);

    expect(isBogusPersonName('録音から自動解析された')).toBe(true);
    expect(isBogusPersonName('全然大丈夫')).toBe(true);
    expect(isBogusPersonName('岡本 亜実')).toBe(false);

    expect(isRomanizedOrHandleName('AKINO ANJI')).toBe(true);
    expect(isRomanizedOrHandleName('Trustile_KANAI')).toBe(true);
    expect(isRomanizedOrHandleName('high野')).toBe(true);
    expect(isRomanizedOrHandleName('木原 みどり')).toBe(false);

    // 401公式チャプター解決ベンチマーク
    const cases: Array<[string, string, string]> = [
      ['インパクトチャプター', '東京', 'IMPACTチャプター'],
      ['ティフォーネットチャプター', '名古屋', 'Tifonetチャプター'],
      ['アルテミスチャプター', '横浜', 'ARTEMISチャプター'],
      ['インビクタスチャプター', '京都', 'インヴィクタスチャプター'],
      ['ナインダーツチャプター', '大阪', 'ナインダーツチャプター'],
      ['志チャプター', '', '志チャプター'],
    ];

    for (const [rawChap, region, expectedName] of cases) {
      const res = auditMeetingSummaryQuality({
        realName: 'テスト 太郎',
        bniChapter: rawChap,
        bniRegion: region,
        bniChapterEvidence: `本人が${rawChap}所属と明言`,
        bniChapterConfidence: 0.96,
      });
      expect(res.cleaned.bniChapter).toBe(expectedName);
      expect(res.fieldStatus.bniChapter).toBe('verified');
    }
  });

  it('全国401公式チャプター検索がカタカナ・漢字・ローマ字・リージョン名で即座にヒットする', () => {
    expect(searchOfficialBNIChapters('インパクト')[0]?.chapter.chapter_name).toBe('IMPACTチャプター');
    expect(searchOfficialBNIChapters('ティフォーネット')[0]?.chapter.chapter_name).toBe('Tifonetチャプター');
    expect(searchOfficialBNIChapters('志').some(r => r.chapter.chapter_name === '志チャプター')).toBe(true);
    expect(searchOfficialBNIChapters('名古屋').length).toBeGreaterThan(0);
    expect(searchOfficialBNIChapters('ARTEMIS')[0]?.chapter.chapter_name).toBe('ARTEMISチャプター');
  });
});

describe('AIファースト・プレビュー＆3秒確認コミット＆1タップ編集（Phase 1〜2）', () => {
  beforeEach(() => {
    store.resetToSampleState();
  });

  it('previewMeetingFromTranscriptはDBを変更せず、事前メモの公式チャプターを反映した編集可能ドラフトを返す', async () => {
    const beforePersons = store.getPersons().length;
    const beforeMeetings = store.getMeetings().length;

    const draft = await store.previewMeetingFromTranscript(
      '木原: 本日はありがとうございました。不動産売買と仲介を中心に事業を行っています。',
      {
        preContextNote: '志チャプター 木原 みどり様',
        meetingType: '1to1',
      }
    );

    // プレビュー段階ではDBを一切変更しない
    expect(store.getPersons().length).toBe(beforePersons);
    expect(store.getMeetings().length).toBe(beforeMeetings);
    expect(draft.bniChapter).toBe('志チャプター');
    expect(draft.bniChapterId).toBe('chap-bni-364');
  });

  it('commitMeetingPreviewDraftでユーザー確定ドラフトを綺麗にDBへ保存し、1タップ編集・要確認判定が正しく機能する', () => {
    const committed = store.commitMeetingPreviewDraft({
      sourceMode: 'ai',
      rawTranscript: '安達直人: 株式会社アスタクトをやっております。インフルエンサー広告代理店がメインです。',
      meetingType: '1to1',
      realName: '安達 直人',
      phoneticName: 'アダチ ナオト',
      companyName: '株式会社アスタクト',
      companyEvidence: '株式会社アスタクトをやっております',
      title: '代表',
      bniChapterId: 'chap-bni-99',
      bniChapter: 'IMPACTチャプター',
      bniRegion: '東京N.E.リージョン (Tokyo N.E.)',
      bniChapterEvidence: '事前メモ: 東京 インパクトチャプター',
      bniCategory: 'インフルエンサー広告代理店',
      overview: '株式会社アスタクト代表の安達直人様との1to1面談。インフルエンサー広告代理店事業を展開。',
      topic: 'インフルエンサーを活用したプロモーションおよびCRM顧客対応支援。',
      promises: ['オーダーメイド腕時計のインフルエンサー展開窓口を安達様が担当'],
      serviceTitle: 'インフルエンサー広告代理店・CRM支援',
      specialties: 'SNSインフルエンサー施策および購入者問い合わせ窓口代行',
      targetClients: 'D2Cブランド・オーダー商材展開企業',
      personalNotes: '勝賀野様の後輩。',
      relationships: [],
      fieldStatus: {
        name: 'verified',
        company: 'verified',
        bniChapter: 'verified',
        category: 'verified',
      },
      warnings: [],
      hadColloquialCleaned: false,
    });

    expect(committed.person.display_name).toBe('安達 直人');
    expect(committed.person.status).toBe('active');
    expect(committed.person.meeting_count).toBeGreaterThanOrEqual(1);

    const orgs = store.getOrgMembershipsForPerson(committed.person.id);
    expect(orgs[0]?.organization_name).toBe('株式会社アスタクト');

    const bnis = store.getBNIMembershipsForPerson(committed.person.id);
    expect(bnis[0]?.chapter_name).toBe('IMPACTチャプター');
    expect(store.getPersonReviewIssues(committed.person.id)).toEqual([]);

    // 1タップ会社名更新
    store.updatePersonPrimaryOrganization(committed.person.id, '株式会社アスタクトHD', '代表取締役');
    expect(store.getOrgMembershipsForPerson(committed.person.id)[0]?.organization_name).toBe('株式会社アスタクトHD');
    expect(store.getOrgMembershipsForPerson(committed.person.id)[0]?.title).toBe('代表取締役');

    // チャプター解除するとBNIタグ付き面談済み人物として要確認リストに浮上する
    store.clearPersonBNIMembership(committed.person.id, false);
    expect(store.getBNIMembershipsForPerson(committed.person.id).length).toBe(0);
    expect(store.getPersonReviewIssues(committed.person.id)).toContain('BNIチャプター未設定');

    // ローマ字氏名の人物も要確認に浮上する
    const romanPerson = store.createPerson({
      display_name: 'AKINO ANJI',
      status: 'active',
      category_tags: ['仕事'],
    });
    expect(store.getPersonReviewIssues(romanPerson.id).some(i => i.includes('ローマ字'))).toBe(true);
  });
});
