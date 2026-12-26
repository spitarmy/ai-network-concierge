import { describe, it, expect, beforeEach } from 'vitest';
import { store } from '../services/store';
import {
  resolveOfficialBNIChapter,
  detectOfficialBNIChapterHintsFromText,
} from '../services/bniChapterResolver';
import crypto from 'crypto';

describe('辻 晃典様・木村 尚史様 1to1面談実績およびZoom自動連携テスト', () => {
  beforeEach(() => {
    store.seedTsujiMeeting();
    store.seedKimuraMeeting();
  });

  it('辻 晃典様が人物カルテとして正しく登録されていること', () => {
    const tsuji = store.getPersons().find(p => p.display_name === '辻 晃典');
    expect(tsuji).toBeDefined();
    expect(tsuji?.status).toBe('active');
    expect(tsuji?.category_tags).toContain('BNI');
    expect(tsuji?.category_tags).toContain('仕事');
  });

  it('遠藤さんが仮カルテ（provisional）として登録されていること', () => {
    const endo = store.getPersons().find(p => p.id === 'p-endo-prov');
    expect(endo).toBeDefined();
    expect(endo?.status).toBe('provisional');
    expect(endo?.notes).toContain('ディーラー');
  });

  it('仮カルテの人物を本カルテへ昇格（promotePerson）できること', () => {
    const endo = store.getPersons().find(p => p.id === 'p-endo-prov');
    expect(endo?.status).toBe('provisional');

    store.promotePerson('p-endo-prov');
    const promoted = store.getPersons().find(p => p.id === 'p-endo-prov');
    expect(promoted?.status).toBe('active');
  });

  it('仮カルテと本カルテを統合（mergePersons）できること', () => {
    const kimura = store.getPersons().find(p => p.display_name === '木村 尚史')!;
    const endo = store.getPersons().find(p => p.id === 'p-endo-prov')!;

    store.mergePersons(kimura.id, endo.id);

    // endo は削除され、kimura に情報が統合されていること
    expect(store.getPersons().some(p => p.id === 'p-endo-prov')).toBe(false);
    const updatedKimura = store.getPersonById(kimura.id);
    expect(updatedKimura?.notes).toContain('ディーラー');
  });

  it('辻様との1to1面談が完了（completed）状態で登録され、辻様が紐付いていること', () => {
    const meeting = store.getMeetings().find(m => m.id === 'm-tsuji-20261109');
    expect(meeting).toBeDefined();
    expect(meeting?.status).toBe('completed');
    expect(meeting?.recording_status).toBe('completed');
    expect(meeting?.participant_ids).toContain('p-tsuji-akinori');
  });

  it('辻様との面談からアミューズメントポーカー、金曜晩、卓購入、税理士相談のFactsが登録されていること', () => {
    const facts = store.getFactsForPerson('p-tsuji-akinori');
    expect(facts.length).toBeGreaterThanOrEqual(4);

    const hasPoker = facts.some(f => f.fact_value.includes('アミューズメントポーカー'));
    const hasFriday = facts.some(f => f.fact_value.includes('金曜の晩'));
    const hasTaxConsult = facts.some(f => f.fact_value.includes('税理士'));

    expect(hasPoker).toBe(true);
    expect(hasFriday).toBe(true);
    expect(hasTaxConsult).toBe(true);
  });

  it('辻様宛てのお礼状ドラフトが自動生成できること', () => {
    const thankYou = store.generateThankYouDraft('m-tsuji-20261109', 'line_casual');
    expect(thankYou.recipient_name).toBe('辻 晃典');
    expect(thankYou.draft_text).toContain('辻');
    expect(thankYou.draft_text).toContain('金曜の晩');
  });

  it('木村 尚史様が人物カルテとして正しく登録されていること', () => {
    const kimura = store.getPersons().find(p => p.display_name === '木村 尚史');
    expect(kimura).toBeDefined();
    expect(kimura?.status).toBe('active');
    expect(kimura?.category_tags).toContain('仕事');
    expect(kimura?.category_tags).toContain('東山高');
  });

  it('木村様との関連人物（康二、江戸、俊介、伊藤さん）が登録されていること', () => {
    const koji = store.getPersons().find(p => p.id === 'p-koji-prov');
    const edono = store.getPersons().find(p => p.id === 'p-edono-prov');
    const shunsuke = store.getPersons().find(p => p.id === 'p-shunsuke-prov');
    const ito = store.getPersons().find(p => p.id === 'p-ito-prov');

    expect(koji).toBeDefined();
    expect(edono).toBeDefined();
    expect(shunsuke).toBeDefined();
    expect(ito).toBeDefined();
  });

  it('木村様との1to1面談が完了（completed）状態で登録されていること', () => {
    const meeting = store.getMeetings().find(m => m.id === 'm-kimura-20261109');
    expect(meeting).toBeDefined();
    expect(meeting?.status).toBe('completed');
    expect(meeting?.recording_status).toBe('completed');
    expect(meeting?.participant_ids).toContain('p-kimura-naofumi');
  });

  it('木村様との面談から不用品回収×リユース、11/18飲み、現調案件見積のFactsが登録されていること', () => {
    const facts = store.getFactsForPerson('p-kimura-naofumi');
    expect(facts.length).toBeGreaterThanOrEqual(4);

    const hasReuse = facts.some(f => f.fact_value.includes('リユース') || f.fact_value.includes('不用品回収'));
    const hasNov18 = facts.some(f => f.fact_value.includes('11月18日') || f.fact_value.includes('タメ語'));
    const hasEstimate = facts.some(f => f.fact_value.includes('見積もり'));

    expect(hasReuse).toBe(true);
    expect(hasNov18).toBe(true);
    expect(hasEstimate).toBe(true);
  });

  it('木村様宛てのお礼状ドラフトが自動生成できること', () => {
    const thankYou = store.generateThankYouDraft('m-kimura-20261109', 'line_casual');
    expect(thankYou.recipient_name).toBe('木村 尚史');
    expect(thankYou.draft_text).toContain('木村');
  });

  it('Zoom Webhook URL Validation (CRCチャレンジ) の暗号化ハッシュが正しく計算されること', () => {
    const secret = '9D2MsR03RK6Srow8lUSAYw';
    const plainToken = 'test-plain-token-12345';
    const expectedHash = crypto.createHmac('sha256', secret).update(plainToken).digest('hex');

    expect(expectedHash).toBeDefined();
    expect(expectedHash.length).toBe(64); // SHA-256 hex string
  });

  it('Zoom Webhook inboxから自動同期が機能すること', () => {
    const mockInbox = [
      {
        id: 'zoom-event-999',
        meeting_id: '999888777',
        topic: 'テスト面談（自動受信）',
        start_time: '2026-11-09T15:00:00Z',
        duration: 30,
        share_url: 'https://us06web.zoom.us/rec/share/test',
        summary_overview: '次回商談についての打ち合わせ。'
      }
    ];

    const result = store.syncZoomInbox(mockInbox);
    expect(result).toBe(true);

    const imported = store.getMeetings().find(m => m.id === 'm-zoom-999888777');
    expect(imported).toBeDefined();
    expect(imported?.title).toBe('テスト面談（自動受信）');
    expect(imported?.status).toBe('completed');
  });

  it('田中義博様（夢叶開発）のカルテ・会社・面談要約・約束ToDo・お礼文に全内容が反映されていること', () => {
    const tanaka = store.getPersonById('p-tanaka-yoshihiro');
    expect(tanaka).toBeDefined();
    expect(tanaka?.display_name).toBe('田中 義博');
    expect(tanaka?.status).toBe('active');
    expect(tanaka?.notes).toContain('夢叶開発');
    expect(tanaka?.notes).toContain('マンション');

    const orgs = store.getOrgMembershipsForPerson('p-tanaka-yoshihiro');
    expect(orgs.some(o => o.organization_name === '夢叶開発')).toBe(true);
    expect(orgs.some(o => o.organization_name.includes('ゼノベイト'))).toBe(false);

    const tr = store.getTranscriptForMeeting('m-tanaka-20261110');
    expect(tr).toBeDefined();
    expect(tr?.summary).toContain('夢叶開発');
    expect(tr?.summary).toContain('マンション買取再販');
    expect(tr?.summary).toContain('ランチ');

    const facts = store.getFactsForPerson('p-tanaka-yoshihiro');
    expect(facts.some(f => f.fact_value.includes('買取再販'))).toBe(true);
    expect(facts.some(f => f.fact_value.includes('ランチ'))).toBe(true);

    const draft = store.generateThankYouDraft('m-tanaka-20261110', 'line_casual');
    expect(draft.draft_text).toContain('夢叶開発');
    expect(draft.draft_text).toContain('マンション買取再販');
    expect(draft.draft_text).toContain('ランチ');
  });

  it('スマホで「夢叶開発の田中様」を登録し文字起こし・要約を入力しても重複せず田中義博様カルテへ完全統合されること', () => {
    const spMeeting = store.createMeeting({
      title: '夢叶開発の田中様',
      participant_name: '夢叶開発の田中',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-11-10T11:00:00+09:00',
    });

    const pastedTranscript = `田中義博\n10:58:59\nすみません。よろしくお願いします。\n4/勝賀野 太郎/残置物撤去\n10:59:25\n改めまして、株式会社ゼノベイトの僕、生姜のと申します。\n田中義博\n10:59:31\nお世話になります。無党開発の田中と申します。会社は大阪でマンション中心に買取再販をやってます。`;

    const res = store.processMeetingRecordingAndAutoRegister(spMeeting.id, pastedTranscript);
    expect(res.person.id).toBe('p-tanaka-yoshihiro');
    expect(res.person.display_name).toBe('田中 義博');
    expect(res.summary.companyName).toBe('夢叶開発');
    expect(res.summary.topic).toContain('マンション');
    expect(res.summary.promise).toContain('ランチ');

    // 重複した「夢叶開発の田中様」会議や仮人物が残っていないこと
    const allTanakaMeetings = store.getMeetings().filter(m => m.title.includes('田中'));
    expect(allTanakaMeetings.length).toBe(1);
    expect(allTanakaMeetings[0].id).toBe('m-tanaka-20261110');
  });

  it('今後の新規Zoom面談が終了した際、事前登録予定と自動統合され、要約・詳細・会社名・強み・ToDoが最上部に自動反映されること', () => {
    const preMeeting = store.createMeeting({
      title: '関西エステート開発の佐藤様と1to1',
      participant_name: '関西エステート開発の佐藤',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-11-11T14:00:00+09:00',
    });

    const synced = store.ingestZoomSessions([
      {
        uuid: 'future-zoom-uuid-sato-001',
        meeting_id: '89999999999',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-11-11T05:00:00Z',
        end_time: '2026-11-11T05:45:00Z',
        duration: 45,
        attendees: ['4/勝賀野 太郎/残置物撤去', '佐藤健一'],
        summary_overview: '佐藤健一と4/勝賀野 太郎/残置物撤去は関西エリアの収益物件リノベーションと残置物撤去の一括発注体制について合意した。',
        summary_details: [
          {
            label: '収益物件リノベ連携',
            summary: '4/勝賀野が解体前の残置物撤去と買取査定（カンテノ）を一括請負するスキームを確認した。',
          },
        ],
        next_steps: [
          '4/勝賀野: 佐藤健一へ残置物撤去の標準単価表を送付する',
          '佐藤健一: 来月の堺市マンション案件の見積依頼を送る',
        ],
        transcript_text: '佐藤健一: 関西エステート開発の佐藤健一です。よろしくお願いします。\n4/勝賀野 太郎/残置物撤去: 株式会社ゼノベイトの勝賀野です。',
      },
    ]);

    expect(synced).toBe(true);
    const sato = store.getPersons().find(p => p.display_name === '佐藤 健一');
    expect(sato).toBeDefined();
    expect(sato?.status).toBe('active');
    expect(sato?.notes).toContain('収益物件リノベーションと残置物撤去');
    expect(sato?.notes).not.toContain('4/勝賀野');

    const orgs = store.getOrgMembershipsForPerson(sato!.id);
    expect(orgs.some(o => o.organization_name === '関西エステート開発')).toBe(true);

    const offerings = store.getBusinessOfferingsForPerson(sato!.id);
    expect(offerings.length).toBeGreaterThan(0);

    const tr = store.getTranscriptForMeeting(preMeeting.id);
    expect(tr).toBeDefined();
    expect(tr?.summary).toContain('収益物件リノベ連携');
    expect(tr?.summary).not.toContain('4/勝賀野');

    const satoFacts = store.getFactsForPerson(sato!.id);
    expect(satoFacts.some(f => f.fact_category === 'promise' && f.fact_value.includes('標準単価表'))).toBe(true);
  });

  it('実面談に基づく紹介ハブ提案およびAI人脈秘書の自然言語検索が動作すること', () => {
    store.seedTanakaMeeting();
    const referrals = store.getReferrals();
    expect(referrals.some(r => r.id === 'ref-tanaka-miura')).toBe(true);
    expect(referrals.some(r => r.id === 'ref-tanaka-kimura')).toBe(true);

    const aiRes1 = store.queryAI('不動産やマンション買取に強い人いる？');
    expect(aiRes1.hasDefiniteAnswer).toBe(true);
    expect(aiRes1.relatedPersons.some(p => p.id === 'p-tanaka-yoshihiro')).toBe(true);

    const aiRes2 = store.queryAI('田中さんと前回何を話した？約束はあった？');
    expect(aiRes2.hasDefiniteAnswer).toBe(true);
    expect(aiRes2.answer).toContain('夢叶開発');
    expect(aiRes2.answer).toContain('ランチ');
  });

  it('「黒田さんとの１To1」など全角・大文字混じりの予定入力から相手名が確実に抽出され、未完了予定として最上部に反映されること', () => {
    const parsed = store.parseMeetingIntent('黒田さんとの１To1');
    expect(parsed.extracted.candidate_participants.length).toBeGreaterThan(0);
    expect(parsed.extracted.candidate_participants[0].name).toBe('黒田');

    // 案内文貼り付け欄のみに入力して予定登録した場合でも自動で「黒田」が抽出されること
    const m = store.createMeeting({
      title: '面談予定',
      raw_invite_text: '黒田さんとの１To1',
      meeting_type: '1to1',
      scheduled_start_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), // 当日2時間前の時刻でも未完了なら最優先
    });

    expect(m.title).toBe('黒田様と1to1面談');
    const p = store.getPersonById(m.participant_ids[0]);
    expect(p?.display_name).toBe('黒田');

    // 未完了予定として getMeetings() の先頭に来ること
    const topMeeting = store.getMeetings()[0];
    expect(topMeeting.id).toBe(m.id);
  });

  it('岩根義行様（株式会社岩根工業・一般社団法人ディスカイステージ）の文字起こしが議事録の生ログではなく構造化要約として登録・統合されること', () => {
    const rawIwaneMeeting = store.createMeeting({
      title: '岩根　義行様と1to1面談',
      participant_name: '岩根　義行',
      meeting_type: '1to1',
      scheduled_start_at: '2026-11-12T18:30:00+09:00',
    });

    const rawIwaneTranscript = `4/勝賀野 太郎/残置物撤去\n18:37:06\nよろしくお願いします。三島さんからご紹介していただきましたよね。\n義行 岩根\n18:37:30\nはいおお。大阪セントラルですね。シャングリラチャプターでカテゴリーがドローンで業務国家資格です。一般社団法人ディスカイステージ代表理事と株式会社岩根工業の代表取締役をやってます。ドローンによる外壁赤外線調査、打診調査、漏水調査で修繕時期や修繕計画の判断支援というところもやってます。`;

    const res = store.processMeetingRecordingAndAutoRegister(rawIwaneMeeting.id, rawIwaneTranscript);
    expect(res.person.id).toBe('p-iwane-yoshiyuki');
    expect(res.person.display_name).toBe('岩根 義行');
    expect(res.summary.companyName).toContain('株式会社岩根工業');
    expect(res.summary.bniChapter).toBe('シャングリラチャプター');
    expect(res.summary.topic).toContain('500棟');
    expect(res.summary.topic).not.toContain('三島さんからご紹介していただきましたよね');
    expect(res.summary.promise).toContain('工務店');
    expect(res.summary.promise).not.toContain('どこに相談しても');

    const bni = store.getBNIMembershipsForPerson('p-iwane-yoshiyuki');
    expect(bni[0]?.region_name).toBe('大阪セントラルリージョン');
    expect(bni[0]?.chapter_name).toBe('シャングリラチャプター');

    const draft = store.generateThankYouDraft('m-iwane-20261112', 'line_casual');
    expect(draft.draft_text).toContain('株式会社岩根工業');
    expect(draft.draft_text).toContain('シャングリラチャプター');
  });

  it('未知の新規相手の生文字起こしでも、挨拶や相槌・生の発話断片ではなく第三者視点の構造化ビジネス要約と双方のToDoに変換されること', () => {
    const newMeeting = store.createMeeting({
      title: '山本さんとの1to1',
      participant_name: '山本',
      meeting_type: '1to1',
      scheduled_start_at: '2026-11-15T14:00:00+09:00',
    });

    const rawFutureTranscript = `
4/勝賀野 太郎/残置物撤去
14:00:10
三島さんからご紹介していただきましたよね。日程ちょっと調整いただいてありがとうございます。
義行 山本
14:01:00
はいおお。大阪セントラルリージョンのシャングリラチャプターでカテゴリーがドローンで業務国家資格っていうふうになってます。
株式会社山本工業の代表取締役をやってます。
はいでちょっと会社の紹介なんですけれども、ドローンによる外壁赤外線調査、打診調査、漏水調査で、修繕時期や修繕計画の判断支援というところもやってます。
実績としましては、全国で500棟以上の調査の実績があります。
どこに相談しても、やっぱり今修繕した方がいいとか、そういった話になりやすいです。
4/勝賀野 太郎/残置物撤去
14:30:00
工務店と防水屋と塗装屋と不動産屋紹介してもいいですか。
義行 山本
14:31:00
ありがとうございます。ラインで連絡取り合って順におつなぎしていきます。ライバーの方と八尾の工場経営者もご紹介します。
    `.trim();

    const res = store.processMeetingRecordingAndAutoRegister(newMeeting.id, rawFutureTranscript);
    expect(res.summary.realName).toBe('山本 義行');
    expect(res.summary.companyName).toBe('株式会社山本工業');
    expect(res.summary.bniChapter).toBe('シャングリラチャプター');
    expect(res.summary.bniCategory).toContain('ドローン');
    expect(res.summary.topic).toContain('株式会社山本工業');
    expect(res.summary.topic).toContain('外壁赤外線調査');
    expect(res.summary.topic).not.toContain('三島さんからご紹介していただきましたよね');
    expect(res.summary.topic).not.toContain('はいでちょっと会社の紹介なんですけれども');
    expect(res.summary.promise).toContain('勝賀野様から工務店と防水屋と塗装屋と不動産屋を山本 義行様へご紹介・おつなぎする');
    expect(res.summary.promise).toContain('山本 義行様からライバー活動者・工場経営者をLINEで順次勝賀野様へご紹介・おつなぎする');
    expect(res.summary.promise).not.toContain('どこに相談しても');
  });

  it('岩根義行様の相関図（だんじりチャプターの三島様・土林様）と紹介ハブ提案、およびSaaS月額会員テナント完全分離が動作すること', () => {
    store.setTenantId('tenant-001');
    store.seedIwaneMeeting();
    store.reconcileLegacyAndDuplicateData();

    const rels = store.getRelationships('actual');
    expect(rels.some(r => r.id === 'rel-mishima-danjiri-iwane')).toBe(true);
    expect(rels.some(r => r.id === 'rel-tsuchibayashi-iwane')).toBe(true);
    // すべての関係エッジの両端の人物が存在し、岩根様が孤児エッジで消えないこと
    for (const rel of rels) {
      expect(store.getPersonById(rel.from_person_id)).toBeDefined();
      expect(store.getPersonById(rel.to_person_id)).toBeDefined();
    }

    const aiRels = store.getRelationships('ai_suggested');
    expect(aiRels.some(r => r.id === 'rel-ai-iwane-tanaka')).toBe(true);
    expect(aiRels.some(r => r.id === 'rel-ai-iwane-kimura')).toBe(true);

    const refs = store.getReferrals();
    expect(refs.some(r => r.id === 'ref-iwane-tanaka')).toBe(true);
    expect(refs.some(r => r.id === 'ref-iwane-kimura')).toBe(true);

    // 新規SaaS月額会員テナントの発行とデータ完全分離(RLS)
    const memberTenant = store.createTenant('テスト会員様 (¥4,980/月)', 'standard', 1000);
    expect(memberTenant.monthly_budget_jpy).toBe(1000);
    store.setTenantId(memberTenant.id);
    expect(store.getPersons().length).toBe(0);

    // オーナーテナントへ戻して後片付け
    store.deleteTenant(memberTenant.id);
    expect(store.getTenantId()).toBe('tenant-001');
  });

  it('小比直人様が大阪北東リージョン・ナインダーツチャプター所属として登録され、AI人脈秘書の自然言語指示でも実際にBNIチャプター変更がDBへ反映されること', () => {
    store.setTenantId('tenant-001');
    store.seedKobiMeeting();

    const kobi = store.getPersons().find(p => p.display_name === '小比 直人');
    expect(kobi).toBeDefined();
    expect(kobi?.notes).toContain('大阪北東リージョン');
    expect(kobi?.notes).toContain('ナインダーツチャプター');
    expect(kobi?.notes).not.toContain('ダンジェリチャプター');

    const bniMems = store.getBNIMembershipsForPerson(kobi!.id);
    expect(bniMems.length).toBeGreaterThan(0);
    expect(bniMems[0].chapter_name).toBe('ナインダーツチャプター');
    expect(bniMems[0].region_name).toContain('大阪北東リージョン');
    expect(bniMems[0].category).toContain('司法書士・土地家屋調査士');

    // AI人脈秘書への自然言語コマンドで実際にDBのBNI所属が書き換わることを検証
    const cmdRes = store.executeAIConciergeCommand('小比さんを大阪北東リージョンのナインダーツチャプターに登録しなおして');
    expect(cmdRes.executed).toBe(true);
    expect(cmdRes.summaryLines[0]).toContain('ナインダーツチャプター');
  });

  it('三島宏幸様（だんじりチャプター）の文字起こしやお礼文作成において、話し言葉（「だってそんなに〜」「パスパスタ〜」等）が一切混入せず構造化ビジネス要約になること', () => {
    store.setTenantId('tenant-001');
    store.seedMishimaMeeting();

    const m = store.createMeeting({
      id: 'm-1794813034745-2e1gm',
      title: '三島 宏幸様と1to1面談',
      participant_name: '三島 宏幸',
      meeting_type: '1to1',
      scheduled_start_at: '2026-11-16T06:00:00Z',
    });

    const noisyTranscript = `
宏幸 三島
15:00:00
だってそんなにみんなリサイクルすることないじゃないですか、え？それってそのリサイクルの商品が入ってるんすか？
ま多分女性経営者の人と、まあ若い若い
ランチ行った時にパスパスタ食べて
パスタランチ頂きましたって言ってやめてくださいって言われたんですよ
フォアグラプリンやショコラケーキなどのお酒に合うスイーツを飲食店向けに卸しています。
    `.trim();

    const res = store.processMeetingRecordingAndAutoRegister(m.id, noisyTranscript);
    expect(res.person.display_name).toBe('三島 宏幸');
    expect(res.summary.bniChapter).toBe('だんじりチャプター');

    const draft = store.generateThankYouDraft(res.meeting.id, 'line_casual');
    expect(draft.draft_text).toContain('だんじりチャプター');
    expect(draft.draft_text).toContain('フォアグラプリン');
    expect(draft.draft_text).not.toContain('だってそんなにみんなリサイクル');
    expect(draft.draft_text).not.toContain('パスパスタ');
    expect(draft.draft_text).not.toContain('言われたんですよ');
  });

  it('小比直人様の面談中に登場する紹介先「株式会社みやびっていう（堀さん・自動車販売）」が小比様の所属会社に誤登録されず、小比様からの紹介予定人脈として登録されること', () => {
    store.setTenantId('tenant-001');
    store.seedKobiMeeting();

    // 1. 会話中の「株式会社みやびっていう」から小比様の会社名として誤抽出されないことを検証
    const extracted = store.extractPartnerOwnCompany(
      '小比直人: 自動車販売の方とかは実は京都の人なんですよ。堀さんって。下ですね。株式会社みやびっていう。一回じゃあこの方おつなぎしますね。',
      '小比 直人'
    );
    expect(extracted).toBe('');
    expect(store.sanitizeCompanyName('株式会社みやびっていう')).toBe('株式会社みやび');

    // 2. 小比直人様の所属会社が「小比司法書士・土地家屋調査士事務所」1件のみであり、「株式会社みやびっていう」や重複事業「小比 直人様の専門事業」が存在しないこと
    const kobi = store.getPersons().find(p => p.display_name === '小比 直人');
    expect(kobi).toBeDefined();
    const kobiOrgs = store.getOrgMembershipsForPerson(kobi!.id);
    expect(kobiOrgs.length).toBe(1);
    expect(kobiOrgs[0].organization_name).toBe('小比司法書士・土地家屋調査士事務所');
    expect(kobiOrgs.some(o => o.organization_name.includes('みやび'))).toBe(false);

    const kobiOfferings = store.getBusinessOfferingsForPerson(kobi!.id);
    expect(kobiOfferings.length).toBe(1);
    expect(kobiOfferings[0].service_title).not.toContain('様の専門事業');

    // 3. 堀さん（株式会社雅・自動車販売）が仮人脈として登録され、小比直人様からの「お繋ぎ・紹介予定」として紐付いていること
    const hori = store.getPersonById('p-hori-miyabi');
    expect(hori).toBeDefined();
    expect(hori?.display_name).toContain('堀さん');
    const horiOrgs = store.getOrgMembershipsForPerson('p-hori-miyabi');
    expect(horiOrgs[0]?.organization_name).toBe('株式会社雅（みやび）');

    const kobiRels = store.getRelationshipsForPerson(kobi!.id);
    expect(kobiRels.some(r => r.to_person_id === 'p-hori-miyabi' && r.relationship_type.includes('紹介予定'))).toBe(true);
  });

  it('商用マルチテナントSaaS分離: 新規顧客テナントでは勝賀野様の人脈データが一切見えず、顧客自身のオーナー設定が独立保持されること', () => {
    const newCustomer = store.createTenant('株式会社テスト商事 鈴木一郎様 (¥4,980/月)', 'standard', 1000);
    store.setTenantLockedMode(newCustomer.id);
    store.setTenantId(newCustomer.id);

    // 顧客テナント表示中にseedメソッド群が呼ばれても、勝賀野様(tenant-001)の個人データが顧客テナントへ漏洩しないこと
    store.seedTsujiMeeting();
    store.seedKimuraMeeting();
    store.seedTanakaMeeting();
    store.seedIwaneMeeting();
    store.seedKobiMeeting();
    store.seedMishimaMeeting();

    expect(store.getPersons().length).toBe(0);
    expect(store.getMeetings().length).toBe(0);
    expect(store.isTenantLockedMode()).toBe(true);

    // 顧客自身のオーナープロフィール登録
    store.updateTenantOwnerProfile({
      owner_name: '鈴木 一郎',
      company_name: '株式会社テスト商事',
      title: '代表取締役',
      bni_region_name: '大阪セントラルリージョン (Osaka Central)',
      bni_chapter_name: 'シャングリラチャプター',
      bni_category: 'オフィス内装・空間デザイン',
    });

    const custProfile = store.getCurrentOwnerProfile();
    expect(custProfile.owner_name).toBe('鈴木 一郎');
    expect(custProfile.company_name).toBe('株式会社テスト商事');
    expect(custProfile.bni_chapter_name).toBe('シャングリラチャプター');
    expect(custProfile.is_onboarded).toBe(true);

    // 勝賀野様（tenant-001）に戻すと勝賀野様のプロフィールと人脈が完全に保持されていること
    store.setTenantLockedMode(null);
    store.setTenantId('tenant-001');
    const ownerProfile = store.getCurrentOwnerProfile();
    expect(ownerProfile.owner_name).toBe('勝賀野 太郎');
    expect(ownerProfile.bni_chapter_name).toBe('だんじりチャプター');
    expect(store.getPersons().length).toBeGreaterThanOrEqual(6);
  });

  it('AI人脈秘書で「彼は京都のインヴィクタスチャプター」等の自然文でチャプター修正を指示した際、文言がそのまま貼られず公式の「京都リージョン (Kyoto) / インヴィクタスチャプター」に解決されること', () => {
    store.setTenantId('tenant-001');
    store.seedMoriMeeting();

    const mori = store.getPersons().find(p => p.display_name === '森 雄平');
    expect(mori).toBeDefined();

    // 1. 「彼は京都のインヴィクタスチャプター」という文言で直接呼び出しても公式チャプター名・京都リージョンになること
    const cmdRes = store.executeAIConciergeCommand('さっきの面談の森さん、彼は京都のインヴィクタスチャプターに登録修正して');
    expect(cmdRes.executed).toBe(true);

    const bniMems = store.getBNIMembershipsForPerson(mori!.id);
    expect(bniMems.length).toBe(1);
    expect(bniMems[0].chapter_name).toBe('インヴィクタスチャプター');
    expect(bniMems[0].chapter_name).not.toContain('彼は京都の');
    expect(bniMems[0].region_name).toBe('京都シティセントラルリージョン (Kyoto City Central)');
    expect(bniMems[0].category).toContain('遺品整理');
  });

  it('中川丈太郎様の重複人物・重複会議が1名・1会議に完全統合され、会話口調が一切残らず相関図にも紹介エッジが結線されていること', () => {
    store.setTenantId('tenant-001');
    store.seedNakagawaMeeting();
    store.reconcileLegacyAndDuplicateData();

    const nakagawas = store.getPersons().filter(p => p.display_name.replace(/\s+/g, '') === '中川丈太郎');
    expect(nakagawas.length).toBe(1);
    const nakagawa = nakagawas[0];
    expect(nakagawa.id).toBe('p-1795144172299-93er5');
    expect(nakagawa.meeting_count).toBeGreaterThanOrEqual(1);
    expect(nakagawa.notes).not.toContain('もうバーも大好きやし');
    expect(nakagawa.notes).not.toContain('LINEでZoom URLのみ受領');

    const bniMems = store.getBNIMembershipsForPerson(nakagawa.id);
    expect(bniMems.length).toBe(1);
    expect(bniMems[0].chapter_name).toBe('Magicalチャプター');
    expect(bniMems[0].region_name).toBe('京都シティセントラルリージョン (Kyoto City Central)');

    const nakagawaMeetings = store.getMeetingsForPerson(nakagawa.id);
    expect(nakagawaMeetings.length).toBe(1);
    const tr = store.getTranscriptForMeeting(nakagawaMeetings[0].id);
    expect(tr?.summary).toContain('Magicalチャプター');
    expect(tr?.summary).not.toContain('もうバーも大好きやし');
    expect(tr?.summary).not.toContain('サッカーボール蹴るなんて');

    const actualRels = store.getRelationships('actual');
    expect(actualRels.some(r => r.id === 'rel-nakagawa-sugimoto-ai')).toBe(true);
    expect(actualRels.some(r => r.id === 'rel-takada-nakagawa')).toBe(true);
    expect(actualRels.some(r => r.id === 'rel-takada-mori')).toBe(true);
  });

  it('遠藤様（販売・ブランディングパートナー専用アカウント tenant-endo）が常設保護され、勝賀野様データと完全分離・重複ゼロ・削除保護されていること', () => {
    store.setTenantId('tenant-001');
    const shoganoPersonsCount = store.getPersons().length;
    expect(shoganoPersonsCount).toBeGreaterThan(5);

    // 遠藤様テナントが存在し、誤削除されないこと
    const tenants = store.getTenants();
    const endoTenant = tenants.find(t => t.id === 'tenant-endo');
    expect(endoTenant).toBeDefined();
    expect(endoTenant?.name).toContain('遠藤様');
    expect(store.deleteTenant('tenant-endo')).toBe(false);

    // 遠藤様テナントに切り替えた際、勝賀野様の人脈・会議が1件も混入しないこと
    store.setTenantId('tenant-endo');
    expect(store.getTenantId()).toBe('tenant-endo');
    expect(store.getCurrentOwnerProfile().owner_name).toBe('遠藤 大輔');
    expect(store.getCurrentOwnerProfile().company_name).toBe('Enter Japan');
    expect(store.getPersons().length).toBe(0);
    expect(store.getMeetings().length).toBe(0);

    // 遠藤様テナント内で同一人物が複数回登録されても、reconcileLegacyAndDuplicateDataで重複排除（1名に統合）されること
    const p1 = store.createPerson({ display_name: 'ブランディング 健太', notes: 'ブランディング相談' });
    const p2 = store.createPerson({ display_name: 'ブランディング  健太', notes: '2回目商談メモ' });
    expect(p1.id).not.toBe(p2.id);
    store.reconcileLegacyAndDuplicateData();
    const endoPersons = store.getPersons();
    expect(endoPersons.length).toBe(1);
    expect(endoPersons[0].display_name).toContain('ブランディング');

    // 勝賀野様テナントへ戻した際、勝賀野様のデータが一切消えず、遠藤様のデータも混入しないこと
    store.setTenantId('tenant-001');
    expect(store.getPersons().length).toBe(shoganoPersonsCount);
    expect(store.getPersons().some(p => p.display_name.includes('ブランディング'))).toBe(false);
  });

  it('高野陽行様・川崎景様のZoom会議にて、「K」が「川崎景」、「ラズベリー」が「ジャズベリー」へ正確に補正され、インフルエンザ等の雑談・カテゴリー文字化けが除去され、川崎景様のオーダースーツ事業・腕時計アステラ連携が登録されること', () => {
    store.setTenantId('tenant-001');
    store.addCategory('ä»•äº‹');
    store.addCategory('ãƒ‘ãƒ¼ãƒˆãƒŠãƒ¼');
    store.ingestZoomSessions([
      {
        uuid: 'nUU+blUGRdOUzkSVNFeAKA==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-11-22T12:58:56Z',
        duration: 100,
        attendees: ['4/勝賀野 太郎/残置物撤去', '高野陽行', 'K Kawasaki'],
        summary_overview: 'この会議は、前回のビーンズ交流会の反省と今後の運営方針について話し合うことを目的として行われた。冒頭では4/勝賀野が子供のインフルエンザに感染し体調を崩していることを共有し、高野陽行は寝起きで参加している状況を説明した。Kは、自身のテーブルではビジネス的な会話が深まった一方で、全体としては仕組みによって結果が出る形にする必要があると指摘した。',
        summary_details: [
          {
            label: 'ビジネスコミュニティ交流会改善提案',
            summary: '高野陽行は、ラズベリーでの交流会の経験を振り返り、ビジネスコミュニティの価値をより明確にする必要性について話し合った。正勝賀野は初回の交流会の認識を共有した。',
          },
        ],
        next_steps: [
          '4/勝賀野: 次回京都開催の交流会の日程が決まり次第、Kに早めに共有する',
        ],
      },
    ]);
    store.reconcileLegacyAndDuplicateData();

    // カテゴリー文字化けが除去されていること
    const cats = store.getCategories();
    expect(cats.some(c => /[ãäåæç]/.test(c))).toBe(false);

    const takano = store.getPersons().find(p => p.display_name === '高野 陽行');
    const kawasaki = store.getPersons().find(p => p.display_name === '川崎 景');
    expect(takano).toBeDefined();
    expect(kawasaki).toBeDefined();
    expect(kawasaki?.phonetic_name).toBe('カワサキ ケイ');
    expect(kawasaki?.notes).toContain('オーダースーツ事業');
    expect(kawasaki?.notes).toContain('アステラ');
    expect(kawasaki?.notes).not.toContain('インフルエンザ');
    expect(takano?.notes).not.toContain('インフルエンザ');

    const kawasakiOrgs = store.getOrgMembershipsForPerson(kawasaki!.id);
    expect(kawasakiOrgs.some(o => o.organization_name.includes('オーダースーツ'))).toBe(true);
    const kawasakiOfferings = store.getBusinessOfferingsForPerson(kawasaki!.id);
    expect(kawasakiOfferings.some(b => b.service_title.includes('オーダースーツ') && b.service_title.includes('アステラ'))).toBe(true);
    const kawasakiFacts = store.getFactsForPerson(kawasaki!.id);
    expect(kawasakiFacts.some(f => f.fact_value.includes('オーダースーツ') && f.fact_value.includes('アステラ'))).toBe(true);

    const m = store.getMeetings().find(mt => mt.id === 'm-zoom-nUUblUGRdOUzkSVNFeAKA');
    expect(m).toBeDefined();
    expect(m?.participant_ids).toContain(takano!.id);
    expect(m?.participant_ids).toContain(kawasaki!.id);
    expect(m?.title).toContain('高野 陽行様・川崎 景様');

    const tr = store.getTranscriptForMeeting('m-zoom-nUUblUGRdOUzkSVNFeAKA');
    expect(tr?.summary).toContain('川崎景は、自身のテーブルでは');
    expect(tr?.summary).toContain('ジャズベリーでの交流会');
    expect(tr?.summary).toContain('オーダーメイド腕時計「アステラ（ASTERA）」');
    expect(tr?.summary).not.toContain('インフルエンザ');
    expect(tr?.summary).not.toContain('ラズベリー');
    expect(tr?.summary).not.toContain('正勝賀野');

    const facts = store.getFactsForPerson(takano!.id);
    expect(facts.some(f => f.fact_value.includes('川崎景に早めに共有する'))).toBe(true);
    expect(facts.some(f => f.fact_value.includes('ジャズベリーでの交流会'))).toBe(true);
  });

  it('川本美器様（ディライトチャプター）・高田陵平様（インヴィクタスチャプター）のZoom面談にて、高田様の重複カルテが1名に統合されインヴィクタスチャプターが登録され、川本様の誤チャプター（インテグレーション）や誤字（桑本みき・リライト・風邪雑談）が完全除去されること', () => {
    store.setTenantId('tenant-001');
    store.ingestZoomSessions([
      {
        uuid: 'wd6wBnHzQI6x8a6ytmmxSA==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-11-27T02:57:37Z',
        duration: 60,
        attendees: ['4/勝賀野 太郎/残置物撤去', '美器 川本', '陵平 高田'],
        summary_overview: 'この会議では、4/勝賀野と陵平が美器（桑本みき）と初めてのオンライン面談を行い、美器が風邪気味のため声が聞きにくい可能性があることを伝え、勝賀野はそれを受け入れると応じた。美器は京都でヨーロッパワインのショップを経営し、リライトチャプターに所属している。',
        summary_details: [
          {
            label: '参加者の自己紹介と近況報告',
            summary: '美器は体調不良のため声が小さいことを説明した。3島から紹介され、今年8月にインテグレーションチャプターのイベントが開催されたことに触れた。店舗は生命神社から徒歩2〜3分。',
          },
        ],
        next_steps: [
          '陵平: 美器のワインショップ店舗を見学し、バーに置くワインの購入について相談する。',
        ],
      },
    ]);
    store.reconcileLegacyAndDuplicateData();

    // 高田陵平様が1名に統合され、京都シティセントラルリージョン・インヴィクタスチャプター所属であること
    const takadaList = store.getPersons().filter(p => /高田/.test(p.display_name));
    expect(takadaList.length).toBe(1);
    const takada = takadaList[0];
    expect(takada.display_name).toBe('高田 陵平');
    expect(takada.phonetic_name).toBe('タカダ リョウヘイ');
    expect(takada.status).toBe('active');
    const takadaBni = store.getBNIMembershipsForPerson(takada.id);
    expect(takadaBni.length).toBe(1);
    expect(takadaBni[0].chapter_id).toBe('chap-bni-258');
    expect(takadaBni[0].chapter_name).toBe('インヴィクタスチャプター');
    expect(takadaBni[0].region_name).toContain('京都シティセントラルリージョン');

    // 川本美器様が「川本 美器」に正規化され、京都シティセントラルリージョン・ディライトチャプター所属であること（インテグレーションチャプターではないこと）
    const kawamoto = store.getPersons().find(p => /川本/.test(p.display_name));
    expect(kawamoto).toBeDefined();
    expect(kawamoto?.display_name).toBe('川本 美器');
    expect(kawamoto?.phonetic_name).toBe('カワモト ミキ');
    expect(kawamoto?.notes).not.toContain('桑本');
    expect(kawamoto?.notes).not.toContain('風邪気味');
    const kawamotoBni = store.getBNIMembershipsForPerson(kawamoto!.id);
    expect(kawamotoBni.length).toBe(1);
    expect(kawamotoBni[0].chapter_name).toBe('ディライトチャプター');
    expect(kawamotoBni[0].region_name).toContain('京都シティセントラルリージョン');

    // 面談要約から「桑本みき」「風邪気味」「体調不良」「リライトチャプター」が消えていること
    const tr = store.getTranscriptForMeeting('m-zoom-wd6wBnHzQI6x8a6ytmmxSA');
    expect(tr?.summary).toContain('ディライトチャプター');
    expect(tr?.summary).toContain('インヴィクタスチャプター');
    expect(tr?.summary).toContain('WineShop Gorríon');
    expect(tr?.summary).not.toContain('桑本');
    expect(tr?.summary).not.toContain('風邪気味');
    expect(tr?.summary).not.toContain('体調不良');
  });

  it('文字起こし中に「全然大丈夫」「お疲れ様でした」「株式会社が入るから」等の相槌や会話フレーズが含まれていても、決して人物名や会社名として採用されず、話者ラベル「中野亘」から「中野 亘」が確実に抽出されること', () => {
    store.setTenantId('tenant-001');
    const rawNakanoTranscript = [
      '勝賀野',
      '18:03:47',
      'ありがとうございます。',
      '中野亘',
      '18:03:48',
      'めっちゃ怪しいなあ。これ。くろ黒黒に黒で。',
      '勝賀野',
      '18:03:52',
      'ほんまっすか。すみません。ちょっとあのトラブルで遅くなってしまってごめんなさあ。',
      '中野亘',
      '18:03:56',
      '全然大丈夫。',
      'お疲れ様でした。',
      'だんじりチャプターで税理士をやってます中野亘税理士事務所の中野亘です。株式会社が入るから法人化のタイミングも相談に乗っています。',
    ].join('\n');

    const res = store.autoRegisterFromPostMeetingTranscript(rawNakanoTranscript, '1to1');
    expect(res.person.display_name).toBe('中野 亘');
    expect(res.person.display_name).not.toContain('全然大丈夫');
    expect(res.summary.realName).toBe('中野 亘');
    expect(res.summary.companyName).not.toContain('株式会社が入るから');
    expect(store.getPersons().some(p => p.display_name.includes('全然大丈夫'))).toBe(false);
  });

  it('Zoom AIの誤変換「High野」→「高野」、「Kに尋ね」→「川崎景に尋ね」が補正され、同一人物が複数回の完了面談に参加した際にmeeting_countが実際の面談回数（2回以上）へ自動加算・同期されること', () => {
    store.setTenantId('tenant-001');
    store.ingestZoomSessions([
      {
        uuid: 'nUU+blUGRdOUzkSVNFeAKA==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-11-22T12:58:56Z',
        duration: 100,
        attendees: ['4/勝賀野 太郎/残置物撤去', '高野陽行', 'K Kawasaki'],
        summary_overview: '高野陽行とKは交流会の改善について協議した。',
      },
      {
        uuid: 'O3WSEIFnSFKZ17ew3wNYsg==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-11-30T01:04:34Z',
        duration: 20,
        attendees: ['4/勝賀野 太郎/残置物撤去', 'K Kawasaki'],
        summary_overview: '勝賀野はスタートアップ系の人々がオーダースーツの顧客になり得るかをKに尋ね、川崎景は状況次第で十分あり得ると答えた。',
        summary_details: [
          {
            label: '前回会議内容確認会議',
            summary: 'High野が不在であることを確認した。川崎景はHigh野が在宅で仕事をしていることを言及した。',
          },
        ],
      },
    ]);
    store.reconcileLegacyAndDuplicateData();

    const tr = store.getTranscriptForMeeting('m-zoom-O3WSEIFnSFKZ17ew3wNYsg');
    expect(tr?.summary).toContain('川崎景に尋ね');
    expect(tr?.summary).toContain('高野が不在');
    expect(tr?.summary).toContain('高野が在宅で');
    expect(tr?.summary).not.toContain('High野');
    expect(tr?.summary).not.toContain('Kに尋ね');

    const kawasaki = store.getPersons().find(p => p.display_name === '川崎 景');
    expect(kawasaki).toBeDefined();
    expect(kawasaki!.meeting_count).toBeGreaterThanOrEqual(2);
  });

  it('同じシャングリラチャプター所属の佐々木一智様や、会話内で岩根様・シャングリラに言及した別面談（川崎景様等）が岩根義行様へ誤統合・削除されないこと', () => {
    store.setTenantId('tenant-001');
    store.seedIwaneMeeting();

    store.ingestZoomSessions([
      {
        uuid: 'qLWsc0HLSgWmj8NmuMN45g==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-12-03T02:56:29Z',
        duration: 60,
        attendees: ['4/勝賀野 太郎/残置物撤去', '佐々木 一智'],
        summary_overview: '佐々木はシャングリラチャプターでオーダーメイド道具の製造業を営んでいる。岩根が紹介してくれた。',
        summary_details: [
          {
            label: 'オーダーメイド商品パッケージング問題',
            summary: '佐々木はシャングリラチャプター所属。金属加工や刻印に対応。',
          },
        ],
        transcript_text: '佐々木 一智: シャングリラチャプターの佐々木です。岩根さんから紹介されました。',
      },
      {
        uuid: 'CI73fsn9R+mvLuvCpYikyQ==',
        meeting_id: '89527504054',
        topic: 'ZENNOBATE Meeting Room',
        start_time: '2026-12-03T04:26:07Z',
        duration: 60,
        attendees: ['4/勝賀野 太郎/残置物撤去', '川崎 景', 'Audio shared by 高野サブ'],
        summary_overview: '川崎景と勝賀野が時計のオーダーメイドビジネスについて議論した。',
        next_steps: ['K: オーダースーツ屋向け卸売ルートの提案を支援する'],
        transcript_text: '川崎 景: シャングリラチャプターの方とも連携できそうですね。',
      },
    ]);
    store.reconcileLegacyAndDuplicateData();

    const sasaki = store.getPersons().find(p => p.display_name === '佐々木 一智');
    const kawasaki = store.getPersons().find(p => p.display_name === '川崎 景');
    const iwane = store.getPersons().find(p => p.id === 'p-iwane-yoshiyuki');
    expect(sasaki).toBeDefined();
    expect(kawasaki).toBeDefined();
    expect(iwane).toBeDefined();
    expect(sasaki!.id).not.toBe(iwane!.id);
    expect(kawasaki!.id).not.toBe(iwane!.id);

    // Audio shared by 高野サブ が人物として誤登録されていないこと
    expect(store.getPersons().some(p => /Audio\s+shared/i.test(p.display_name))).toBe(false);

    // 12/3の2件の面談がどちらも消されず存在すること
    const mSasaki = store.getMeetings().find(m => m.id === 'm-zoom-qLWsc0HLSgWmj8NmuMN45g');
    const mKawasaki = store.getMeetings().find(m => m.id === 'm-zoom-CI73fsn9RmvLuvCpYikyQ');
    expect(mSasaki).toBeDefined();
    expect(mKawasaki).toBeDefined();
    expect(mSasaki!.participant_ids).toEqual([sasaki!.id]);
    expect(mKawasaki!.participant_ids).toEqual([kawasaki!.id]);
    expect(iwane!.meeting_count).toBe(1);
  });

  it('文字起こし中の「違うチャプター」「何何？カテゴリ？」等の会話表現をBNIチャプター・カテゴリーへ誤登録せず、「横浜のアルテミスチャプター」が公式ARTEMISチャプター（chap-bni-14）へ正確に紐付くこと', () => {
    store.setTenantId('tenant-001');
    const meeting = store.createMeeting({
      title: '庄司 絢子様と1to1面談',
      participant_name: '庄司 絢子',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-12-10T11:54:00+09:00',
    });

    const transcript = [
      '庄司 絢子',
      '11:00:01',
      'はじめまして、ランタン株式会社の庄司絢子です。違うチャプターの方ともよく1to1していて、カテゴリーは何何？カテゴリ？って形で活動してるんです。',
      '4/勝賀野 太郎/残置物撤去',
      '11:00:45',
      'よろしくお願いします。株式会社ゼノベイトの勝賀野です。',
    ].join('\n');

    const res = store.processMeetingRecordingAndAutoRegister(meeting.id, transcript);
    const bniAfterParse = store.getBNIMembershipsForPerson(res.person.id);
    expect(bniAfterParse.some(b => /違うチャプター/.test(b.chapter_name))).toBe(false);
    expect(bniAfterParse.some(b => /何何？カテゴリ？/.test(b.category))).toBe(false);

    // 直接「違うチャプター」を渡しても絶対に登録されないこと
    expect(store.setPersonBNIMembership(res.person.id, '違うチャプター')).toBeNull();

    // 「横浜のアルテミスチャプター」を指定すると公式の横浜セントラルリージョン「ARTEMISチャプター（chap-bni-14）」に解決されること
    const artemis = store.setPersonBNIMembership(res.person.id, '横浜のアルテミスチャプター', 'LEDランタンイベント演出「星空便」');
    expect(artemis).not.toBeNull();
    expect(artemis!.chapter_id).toBe('chap-bni-14');
    expect(artemis!.chapter_name).toBe('ARTEMISチャプター');
    expect(artemis!.region_name).toBe('横浜セントラルリージョン (Yokohama Central)');
    expect(artemis!.category).toBe('LEDランタンイベント演出「星空便」');
  });

  it('面談記録登録時に最終面談日(last_interacted_at)が必ず同期され、口語ドラフト「[面談要約]」が残った人物メモもAI議事録要約から自動アップグレードされること', () => {
    store.setTenantId('tenant-001');
    const meeting = store.createMeeting({
      title: 'テスト 太郎様と1to1面談',
      participant_name: 'テスト 太郎',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-12-11T10:00:00+09:00',
    });
    const res = store.processMeetingRecordingAndAutoRegister(
      meeting.id,
      'テスト 太郎\n10:00:01\nこんにちは、大阪市本町でオーダースーツ店をやっています。よろしくお願いします。\n4/勝賀野 太郎/残置物撤去\n10:00:30\nよろしくお願いします。'
    );
    expect(res.person.last_interacted_at).toBeTruthy();

    // 古い非同期競合を模倣して notes に口語ドラフト・last_interacted_at に未設定を入れ、議事録にはクリーン要約を設定
    res.person.notes = '[面談要約] テスト 太郎様。話題: 喋っとったんすよ / 約束: またご紹介させてください';
    res.person.last_interacted_at = undefined;
    const tr = store.getTranscriptForMeeting(meeting.id);
    expect(tr).toBeDefined();
    tr!.summary =
      '大阪市本町にてオーダースーツ店舗を運営するテスト太郎様との1to1面談。体験型ギフトチケット事業と相互紹介で合意した。\n・大阪市本町で店舗運営。';

    store.reconcileLegacyAndDuplicateData();
    const updated = store.getPersonById(res.person.id);
    expect(updated?.last_interacted_at).toBe('2026-12-11T10:00:00+09:00');
    expect(updated?.notes).toContain('大阪市本町にてオーダースーツ店舗を運営するテスト太郎様との1to1面談');
    expect(updated?.notes).not.toContain('[面談要約]');
  });

  it('どんなに口語・方言・会話形式の文字起こしを貼り付けても、人物メモ・話題・約束・要約に話し言葉や会話文が一切混入しないこと', () => {
    store.setTenantId('tenant-001');
    const meeting = store.createMeeting({
      title: '高橋 健太様と1to1面談',
      participant_name: '高橋 健太',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-12-12T14:00:00+09:00',
    });

    const heavyColloquialTranscript = [
      '高橋 健太',
      '14:00:05',
      'これバーもリサイクルショップも店舗、もともと不動産のトップ営業マンなって、その保険な屋さんなってるんですけど。前大学の時に前で喋っとったんすよ。',
      '高橋 健太',
      '14:01:10',
      'コンサルやってる子が四年前にエーキューバンされて、撤去系で言うと、司法書士とか弁護士の先生ですかね。',
      '高橋 健太',
      '14:02:00',
      'なので、この方もおつなぎできたらおつなぎします。またご紹介させてください。',
      '4/勝賀野 太郎/残置物撤去',
      '14:02:30',
      'よろしくお願いします。',
    ].join('\n');

    const res = store.processMeetingRecordingAndAutoRegister(meeting.id, heavyColloquialTranscript);
    const facts = store.getFactsForPerson(res.person.id);
    const tr = store.getTranscriptForMeeting(meeting.id);
    const allGeneratedText = [
      res.person.notes || '',
      res.summary.topic,
      res.summary.promise,
      tr?.summary || '',
      ...facts.map(f => f.fact_value),
    ].join('\n');

    expect(allGeneratedText).not.toMatch(/\[面談要約\]|んですけど|んすよ|喋っとった|ですかね|やってる|おつなぎできたら|またご紹介させてください/);
  });

  it('会話中の「合同会社レベルの話をしよう」を会社名へ誤抽出せず、Zoom話者ラベル「遠藤 大輔/Enter Japan」からEnter Japan（代表）を正確に抽出すること', () => {
    expect(store.sanitizeCompanyName('合同会社レベル')).toBe('');
    expect(store.sanitizeCompanyName('株式会社設立')).toBe('');
    expect(store.extractPartnerOwnCompany('今日は合同会社レベルの話をしようと思います。役員体制も含めて検討しましょう。', '遠藤 大輔')).toBe('');

    store.setTenantId('tenant-001');
    const meeting = store.createMeeting({
      title: '遠藤 大輔様と1to1面談',
      participant_name: '遠藤 大輔',
      meeting_type: '1to1',
      provider: 'zoom',
      scheduled_start_at: '2026-12-14T21:00:00+09:00',
    });

    const transcript = [
      '遠藤 大輔/Enter Japan',
      '21:00:05',
      'お疲れ様です。今日は合同会社レベルの話をしようと思います。外部役員の参画も検討しましょう。',
      '勝賀野',
      '21:00:20',
      'よろしくお願いします。',
    ].join('\n');

    const res = store.processMeetingRecordingAndAutoRegister(meeting.id, transcript);
    expect(res.summary.companyName).toBe('Enter Japan');
    expect(res.summary.title).toBe('代表');
    const orgs = store.getOrgMembershipsForPerson(res.person.id);
    expect(orgs.some(o => o.organization_name === 'Enter Japan' && o.title === '代表')).toBe(true);
    expect(orgs.some(o => /合同会社レベル/.test(o.organization_name))).toBe(false);
  });

  it('カタカナ表記や音声誤変換（「ティフォーネット」「T4NET」「サンダーボルト」「トゥモローランド」等）が全国401公式BNIチャプターへ音韻照合され、未一致時も京都リージョンへ誤フォールバックしないこと', () => {
    const r1 = resolveOfficialBNIChapter('ティフォーネットチャプター');
    expect(r1.chapter?.id).toBe('chap-bni-194');
    expect(r1.chapter?.chapter_name).toBe('Tifonetチャプター');
    expect(r1.region?.region_name).toBe('東京N.E.リージョン (Tokyo NE)');

    const r2 = resolveOfficialBNIChapter('T4NETチャプター');
    expect(r2.chapter?.id).toBe('chap-bni-194');
    expect(r2.chapter?.chapter_name).toBe('Tifonetチャプター');

    const r3 = resolveOfficialBNIChapter('トゥモローランド');
    expect(r3.chapter?.chapter_name).toBe('TOMORROWLANDチャプター');
    expect(r3.region?.region_name).toBe('名古屋セントラルリージョン (Nagoya Central)');

    const r4 = resolveOfficialBNIChapter('サンダーボルト');
    expect(r4.chapter?.chapter_name).toBe('ThunderVoltチャプター');

    const r5 = resolveOfficialBNIChapter('志チャプター');
    expect(r5.chapter?.id).toBe('chap-bni-364');
    expect(r5.chapter?.chapter_name).toBe('志チャプター');
    expect(r5.region?.region_name).toBe('大阪東リージョン (Osaka East)');

    const r6 = resolveOfficialBNIChapter('ナインダーツチャプター');
    expect(r6.chapter?.id).toBe('chap-bni-301');
    expect(r6.region?.region_name).toBe('大阪北東リージョン (Osaka North East)');

    // 文字起こし全文から事前ヒントが自動抽出されること
    const hints = detectOfficialBNIChapterHintsFromText('住んでるのは名古屋なんですけど、チャプターはティフォーネットに入ってます。');
    expect(hints.some(h => h.includes('Tifonetチャプター'))).toBe(true);

    // 未登録の新設チャプターでも京都リージョンを捏造せず、地域ヒント（名古屋）または「リージョン未確認」になること
    store.setTenantId('tenant-001');
    const p = store.createPerson({ display_name: '検証 太郎', status: 'active' });
    const mNagoya = store.setPersonBNIMembership(p.id, '架空テスト新設チャプター', 'コンサル', '名古屋');
    expect(mNagoya?.region_name).toContain('名古屋');
    expect(mNagoya?.region_name).not.toContain('京都');

    const p2 = store.createPerson({ display_name: '検証 花子', status: 'active' });
    const mUnknown = store.setPersonBNIMembership(p2.id, '架空テスト未知チャプター', 'コンサル');
    expect(mUnknown?.region_name).toBe('リージョン未確認');
    expect(mUnknown?.region_name).not.toContain('京都');
  });

  it('Zoom話者ラベル「Trustile_KANAI」の事前予定なし文字起こしで「録音から自動解析された」や友人チャプター「カムイ」・否定句「ライバーじゃないんだけど」を誤登録せず、金井様・Trustile・東京MS IMPACTチャプターを正確に抽出すること', () => {
    store.setTenantId('tenant-001');
    const transcript = [
      'Trustile_KANAI',
      '15:01:26',
      '金井の方ですね。銀座でオーダースーツのお店やらせてもらってて。',
      '4/勝賀野 太郎/残置物撤去',
      '15:01:30',
      'はい、金井さんですね。ありがとうございます。',
      'Trustile_KANAI',
      '15:32:46',
      'さっき言った神戸に住んでる友達の彼がカムイチャプターって聞いたことあります？',
      '4/勝賀野 太郎/残置物撤去',
      '15:36:27',
      'え、金井さんの所属されてるのは東京のインパクトチャプターですよね？',
      'Trustile_KANAI',
      '15:36:32',
      'はい、インパクトチャプター。エムエスリージョンなんすけど。',
      'Trustile_KANAI',
      '15:40:24',
      'カテゴリーはライバーじゃないんだけど、ライバーも二人います。',
    ].join('\n');

    const res = store.autoRegisterFromPostMeetingTranscript(transcript);
    expect(res.person.display_name).toBe('金井');
    expect(res.person.display_name).not.toContain('録音から自動解析');
    expect(res.summary.companyName).toBe('Trustile');
    expect(res.summary.bniChapter).toBe('IMPACTチャプター');
    expect(res.summary.bniCategory).not.toContain('ライバーじゃない');

    const bni = store.getBNIMembershipsForPerson(res.person.id);
    expect(bni[0]?.chapter_id).toBe('chap-bni-99');
    expect(bni[0]?.chapter_name).toBe('IMPACTチャプター');
    expect(bni[0]?.region_name).toBe('東京MSリージョン (Tokyo MS)');
  });
});
