import { describe, it, expect, beforeEach } from 'vitest';
import {
  OWNER_NODE_ID,
  buildUnifiedGraphModel,
  classifyRelationship,
} from '../services/graphLayoutEngine';
import { store } from '../services/store';
import { Person, PersonRelationship, TenantOwnerProfile } from '../types';

const TEST_OWNER: TenantOwnerProfile = {
  owner_name: '勝賀野 太郎',
  company_name: '株式会社ZENNOBATE',
  bni_chapter_name: 'だんじりチャプター',
};

function generateSyntheticNetwork(personCount: number): {
  persons: Person[];
  relationships: PersonRelationship[];
} {
  const persons: Person[] = [];
  const relationships: PersonRelationship[] = [];
  const now = '2026-12-01T00:00:00Z';

  for (let i = 0; i < personCount; i++) {
    const isProv = i % 5 === 4;
    persons.push({
      id: `p-syn-${i}`,
      tenant_id: 'tenant-test',
      display_name: isProv ? `仮関係者 ${i}` : `テスト人脈 ${i}`,
      phonetic_name: `テストジンミャク ${i}`,
      status: isProv ? 'provisional' : 'active',
      category_tags: i % 2 === 0 ? ['BNI', '仕事'] : ['仕事'],
      service_areas: ['京都府'],
      meeting_count: i % 4,
      created_at: now,
      updated_at: now,
    });
  }

  for (let i = 0; i < personCount; i++) {
    const target1 = (i + 1) % personCount;
    const target2 = (i + 7) % personCount;
    relationships.push({
      id: `rel-syn-a-${i}`,
      tenant_id: 'tenant-test',
      from_person_id: `p-syn-${i}`,
      to_person_id: `p-syn-${target1}`,
      relationship_type: i % 3 === 0 ? '紹介元（ご縁の起点）' : '共同プロジェクト・協業',
      is_ai_inferred: false,
      confidence: 1.0,
      evidence_text: `検証用実関係 ${i} -> ${target1}`,
    });
    if (i % 2 === 0) {
      relationships.push({
        id: `rel-syn-ai-${i}`,
        tenant_id: 'tenant-test',
        from_person_id: `p-syn-${i}`,
        to_person_id: `p-syn-${target2}`,
        relationship_type: 'AI紹介推薦（シナジー候補）',
        is_ai_inferred: true,
        confidence: 0.92,
        evidence_text: `検証用AI推薦 ${i} -> ${target2}`,
      });
    }
  }

  return { persons, relationships };
}

describe('人脈相関図 v1.3 統合レイアウト＆回帰テスト', () => {
  beforeEach(() => {
    store.resetToSampleState();
  });

  it('人物ID単位でノードを統合し、同一人物が複数関係を持っても重複ノードを作らず接続線を増やす', () => {
    const now = '2026-12-01T00:00:00Z';
    const persons: Person[] = [
      { id: 'p-a', tenant_id: 't1', display_name: '田中 太郎', phonetic_name: 'タナカ', status: 'active', category_tags: ['BNI'], service_areas: [], meeting_count: 2, created_at: now, updated_at: now },
      { id: 'p-b', tenant_id: 't1', display_name: '佐藤 花子', phonetic_name: 'サトウ', status: 'active', category_tags: ['BNI'], service_areas: [], meeting_count: 1, created_at: now, updated_at: now },
      { id: 'p-c', tenant_id: 't1', display_name: '鈴木 一郎', phonetic_name: 'スズキ', status: 'active', category_tags: ['仕事'], service_areas: [], meeting_count: 1, created_at: now, updated_at: now },
    ];
    const relationships: PersonRelationship[] = [
      { id: 'r1', tenant_id: 't1', from_person_id: 'p-a', to_person_id: 'p-b', relationship_type: '紹介元（BNI経由）', is_ai_inferred: false, confidence: 1, evidence_text: 'AからBへ紹介' },
      { id: 'r2', tenant_id: 't1', from_person_id: 'p-b', to_person_id: 'p-a', relationship_type: '共同プロジェクト・協業', is_ai_inferred: false, confidence: 1, evidence_text: 'BとAが協業' },
      { id: 'r3', tenant_id: 't1', from_person_id: 'p-a', to_person_id: 'p-c', relationship_type: 'こちらが紹介・繋ぐ', is_ai_inferred: false, confidence: 1, evidence_text: 'AからCへ紹介' },
    ];

    const model = buildUnifiedGraphModel({
      owner: TEST_OWNER,
      persons,
      relationships,
      bniMemberships: [],
      orgMemberships: [],
      mode: 'actual',
      categoryFilter: 'ALL',
      directionFilter: 'all',
      searchQuery: '',
      showProvisional: true,
      selectedPersonId: null,
      displayLimit: 24,
    });

    // ノードは オーナー(1) + 人物3名 = 4ノード（重複ゼロ）
    expect(model.nodes.length).toBe(4);
    expect(new Set(model.nodes.map(n => n.id)).size).toBe(4);
    expect(model.nodeMap.get(OWNER_NODE_ID)?.kind).toBe('owner');

    // 関係エッジは3本すべて保持され、A<->B間の2本は異なる曲率オフセットで重なり回避
    const relEdges = model.edges.filter(e => e.edgeCategory !== 'owner_link');
    expect(relEdges.length).toBe(3);
    const e1 = relEdges.find(e => e.id === 'r1')!;
    const e2 = relEdges.find(e => e.id === 'r2')!;
    expect(e1.curveOffset).not.toBe(e2.curveOffset);
  });

  it('既存データ上の紹介方向(from_person_id -> to_person_id)とグラフの矢印方向(sourceId -> targetId)が100%一致する', () => {
    const allPersons = store.getPersons();
    const actualRels = store.getRelationships('actual');
    const aiRels = store.getRelationships('ai_suggested');

    for (const mode of ['actual', 'ai_suggested'] as const) {
      const targetRels = mode === 'actual' ? actualRels : aiRels;
      const model = buildUnifiedGraphModel({
        owner: store.getCurrentOwnerProfile(),
        persons: allPersons,
        relationships: [...actualRels, ...aiRels],
        bniMemberships: allPersons.flatMap(p => store.getBNIMembershipsForPerson(p.id)),
        orgMemberships: allPersons.flatMap(p => store.getOrgMembershipsForPerson(p.id)),
        mode,
        categoryFilter: 'ALL',
        directionFilter: 'all',
        searchQuery: '',
        showProvisional: true,
        selectedPersonId: null,
        displayLimit: 100,
      });

      const relEdges = model.edges.filter(e => e.edgeCategory !== 'owner_link');
      expect(relEdges.length).toBeGreaterThan(0);

      for (const edge of relEdges) {
        const original = targetRels.find(r => r.id === edge.relationshipId);
        expect(original).toBeDefined();
        expect(edge.sourceId).toBe(original!.from_person_id);
        expect(edge.targetId).toBe(original!.to_person_id);
        expect(edge.isAiInferred).toBe(mode === 'ai_suggested');
      }
    }
  });

  it('仮人脈は実人脈と明確に区別(kind=provisional, ring=2)され、フィルター切替が正しく動作する', () => {
    const allPersons = store.getPersons();
    const actualRels = store.getRelationships('actual');

    const withProv = buildUnifiedGraphModel({
      owner: store.getCurrentOwnerProfile(),
      persons: allPersons,
      relationships: actualRels,
      bniMemberships: allPersons.flatMap(p => store.getBNIMembershipsForPerson(p.id)),
      orgMemberships: allPersons.flatMap(p => store.getOrgMembershipsForPerson(p.id)),
      mode: 'actual',
      categoryFilter: 'ALL',
      directionFilter: 'all',
      searchQuery: '',
      showProvisional: true,
      selectedPersonId: null,
      displayLimit: 50,
    });

    const provNodes = withProv.nodes.filter(n => n.kind === 'provisional');
    for (const pn of provNodes) {
      expect(pn.ring).toBe(2);
    }

    const withoutProv = buildUnifiedGraphModel({
      owner: store.getCurrentOwnerProfile(),
      persons: allPersons,
      relationships: actualRels,
      bniMemberships: allPersons.flatMap(p => store.getBNIMembershipsForPerson(p.id)),
      orgMemberships: allPersons.flatMap(p => store.getOrgMembershipsForPerson(p.id)),
      mode: 'actual',
      categoryFilter: 'ALL',
      directionFilter: 'all',
      searchQuery: '',
      showProvisional: false,
      selectedPersonId: null,
      displayLimit: 50,
    });

    expect(withoutProv.nodes.filter(n => n.kind === 'provisional').length).toBe(0);

    // 方向フィルター（紹介元のみ）でエッジが正確に絞り込まれる
    const originOnly = buildUnifiedGraphModel({
      owner: store.getCurrentOwnerProfile(),
      persons: allPersons,
      relationships: actualRels,
      bniMemberships: allPersons.flatMap(p => store.getBNIMembershipsForPerson(p.id)),
      orgMemberships: allPersons.flatMap(p => store.getOrgMembershipsForPerson(p.id)),
      mode: 'actual',
      categoryFilter: 'ALL',
      directionFilter: 'referrer_origin',
      searchQuery: '',
      showProvisional: true,
      selectedPersonId: null,
      displayLimit: 50,
    });

    const originEdges = originOnly.edges.filter(e => e.edgeCategory !== 'owner_link');
    for (const oe of originEdges) {
      expect(oe.edgeCategory).toBe('referrer_origin');
    }
  });

  it('30人・100人・500人・1,000人の相関図スケールテストで重複ゼロ・段階的表示・高速描画(<250ms)を満たす', () => {
    for (const scale of [30, 100, 500, 1000]) {
      const { persons, relationships } = generateSyntheticNetwork(scale);
      const t0 = performance.now();
      const targetLastRealId = `p-syn-${scale - 2}`; // 上限外の人物を選択したケース
      const model = buildUnifiedGraphModel({
        owner: TEST_OWNER,
        persons,
        relationships,
        bniMemberships: [],
        orgMemberships: [],
        mode: 'actual',
        categoryFilter: 'ALL',
        directionFilter: 'all',
        searchQuery: '',
        showProvisional: false,
        selectedPersonId: targetLastRealId,
        displayLimit: 24,
      });
      const elapsedMs = performance.now() - t0;

      expect(elapsedMs).toBeLessThan(250);
      // 重複ノードゼロ
      expect(new Set(model.nodes.map(n => n.id)).size).toBe(model.nodes.length);
      // 段階的表示スコープが効いて初期描画ノード数を適正範囲に抑制しつつ、選択人物は確実に含まれる
      expect(model.visibleRealCount).toBeLessThanOrEqual(26);
      expect(model.nodeMap.has(targetLastRealId)).toBe(true);
      expect(model.hiddenRealCount).toBeGreaterThanOrEqual(0);
    }
  });

  it('関係種別の分類ヘルパーと既存ストアの作成・削除APIが正常に維持されている', () => {
    expect(
      classifyRelationship({
        id: 't1',
        tenant_id: 'tenant-001',
        from_person_id: 'a',
        to_person_id: 'b',
        relationship_type: 'AI紹介推薦（協業）',
        is_ai_inferred: true,
        confidence: 0.9,
        evidence_text: 'AI推薦',
      }).edgeCategory
    ).toBe('ai_synergy');

    const persons = store.getPersons();
    expect(persons.length).toBeGreaterThanOrEqual(2);
    const beforeCount = store.getRelationships('actual').length;
    const created = store.createRelationship({
      from_person_id: persons[0].id,
      to_person_id: persons[1].id,
      relationship_type: '共同プロジェクト・協業',
      is_ai_inferred: false,
      evidence_text: '回帰テスト用エッジ',
    });
    expect(store.getRelationships('actual').length).toBe(beforeCount + 1);
    store.deleteRelationship(created.id);
    expect(store.getRelationships('actual').length).toBe(beforeCount);
  });
});
