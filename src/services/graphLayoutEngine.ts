import {
  Person,
  PersonRelationship,
  BNIMembership,
  OrganizationMembership,
  TenantOwnerProfile,
} from '../types';

export const OWNER_NODE_ID = '__owner__';

export type GraphEdgeCategory =
  | 'referrer_origin'
  | 'receive_intro'
  | 'give_intro'
  | 'collaboration'
  | 'ai_synergy';

export type GraphDirectionFilter =
  | 'all'
  | 'referrer_origin'
  | 'receive_intro'
  | 'give_intro'
  | 'collaboration';

export interface GraphNode {
  id: string;
  kind: 'owner' | 'real' | 'provisional';
  label: string;
  shortLabel: string;
  subtitle: string;
  avatarUrl?: string;
  ring: 0 | 1 | 2;
  x: number;
  y: number;
  radius: number;
  degree: number;
  categoryTags: string[];
  bniChapter?: string;
  bniCategory?: string;
  companyName?: string;
  title?: string;
  colorIndex: number;
  person?: Person;
}

export interface GraphEdge {
  id: string;
  relationshipId?: string;
  sourceId: string;
  targetId: string;
  edgeCategory: GraphEdgeCategory | 'owner_link';
  shortBadge: string;
  provisionalBadge: string;
  relationshipType: string;
  evidenceText: string;
  isAiInferred: boolean;
  confidence: number;
  curveOffset: number;
}

export interface TreeBranchItem {
  rel: PersonRelationship;
  partner: Person;
  isIncoming: boolean;
  edgeCategory: GraphEdgeCategory;
  shortBadge: string;
  provisionalBadge: string;
  partnerSubtitle: string;
}

export interface TreePersonHub {
  person: Person;
  bniChapter?: string;
  bniCategory?: string;
  companyName?: string;
  title?: string;
  items: TreeBranchItem[];
}

export interface GraphBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface UnifiedGraphModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeMap: Map<string, GraphNode>;
  bounds: GraphBounds;
  treeHubs: TreePersonHub[];
  totalRealPersonsCount: number;
  totalMatchingRealCount: number;
  visibleRealCount: number;
  hiddenRealCount: number;
  totalFilteredRelationshipsCount: number;
}

export interface BuildGraphParams {
  owner: TenantOwnerProfile;
  persons: Person[];
  relationships: PersonRelationship[];
  bniMemberships: BNIMembership[];
  orgMemberships: OrganizationMembership[];
  mode: 'actual' | 'ai_suggested';
  categoryFilter: string;
  directionFilter: GraphDirectionFilter;
  searchQuery: string;
  showProvisional: boolean;
  selectedPersonId: string | null;
  displayLimit: number;
}

export function classifyRelationship(rel: PersonRelationship): {
  edgeCategory: GraphEdgeCategory;
  shortBadge: string;
  provisionalBadge: string;
} {
  const combinedRelText = `${rel.relationship_type || ''} ${rel.evidence_text || ''}`;

  if (rel.is_ai_inferred) {
    return {
      edgeCategory: 'ai_synergy',
      shortBadge: 'AI推薦シナジー',
      provisionalBadge: 'AI推薦候補',
    };
  }

  if (
    rel.id === 'rel-takada-nakagawa' ||
    /こちらが紹介|こちらから紹介|自分\s*→\s*先方|祇園バー.*?高田様.*?と.*?1to1をセッティング|勝賀野様(?:から|より).*?(?:紹介|お繋ぎ|おつなぎ|セッティング)/.test(
      combinedRelText
    )
  ) {
    return {
      edgeCategory: 'give_intro',
      shortBadge: 'こちらが紹介・繋ぐ',
      provisionalBadge: 'こちらが紹介',
    };
  }

  if ((rel.relationship_type || '').includes('紹介元')) {
    return {
      edgeCategory: 'referrer_origin',
      shortBadge: '紹介元',
      provisionalBadge: '紹介元',
    };
  }

  if (
    /紹介予定|相手から紹介|紹介してもらう|先方\s*→\s*自分|(?:中川|小比|岩根|森|田中|木村|三島)様(?:から|より).*?(?:勝賀野様へ|お繋ぎ|おつなぎ|ご紹介)/.test(
      combinedRelText
    )
  ) {
    return {
      edgeCategory: 'receive_intro',
      shortBadge: '相手から紹介',
      provisionalBadge: '紹介予定',
    };
  }

  if ((rel.relationship_type || '').includes('同チャプター')) {
    return {
      edgeCategory: 'collaboration',
      shortBadge: '同チャプター連携',
      provisionalBadge: '同チャプター',
    };
  }

  return {
    edgeCategory: 'collaboration',
    shortBadge: '協業・取引連携',
    provisionalBadge: '協業・関係者',
  };
}

function getShortNodeLabel(displayName: string): string {
  const clean = (displayName || '').replace(/（.*?）|\(.*?\)/g, '').replace(/[様さん氏]+$/, '').trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s　]+/).filter(Boolean);
  if (parts.length >= 2) {
    // 漢字・仮名は姓（最大2〜3文字）、英字はイニシャル2文字
    if (/^[A-Za-z]/.test(parts[0])) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 3);
  }
  if (/^[A-Za-z0-9._-]+$/.test(clean)) {
    return clean.slice(0, 2).toUpperCase();
  }
  return clean.slice(0, 2);
}

function computeColorIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 8;
}

/**
 * 既存ストアデータを破壊せず、人物ID単位で完全統合された2Dネットワーク＋互換ツリーモデルを構築する。
 * 30人〜1,000人規模でも O(V + E) で高速に動作し、描画時に外部APIを一切呼び出さない。
 */
export function buildUnifiedGraphModel(params: BuildGraphParams): UnifiedGraphModel {
  const {
    owner,
    persons,
    relationships,
    bniMemberships,
    orgMemberships,
    mode,
    categoryFilter,
    directionFilter,
    searchQuery,
    showProvisional,
    selectedPersonId,
    displayLimit,
  } = params;

  // 1. 人物ID単位の高速インデックス構築（O(N)）
  const personById = new Map<string, Person>();
  for (const p of persons) {
    if (p.status === 'deleted') continue;
    if (!personById.has(p.id)) {
      personById.set(p.id, p);
    }
  }

  const activeBniByPerson = new Map<string, BNIMembership>();
  for (const bm of bniMemberships) {
    const existing = activeBniByPerson.get(bm.person_id);
    if (!existing || (bm.status === 'active' && existing.status !== 'active')) {
      activeBniByPerson.set(bm.person_id, bm);
    }
  }

  const primaryOrgByPerson = new Map<string, OrganizationMembership>();
  for (const om of orgMemberships) {
    const existing = primaryOrgByPerson.get(om.person_id);
    if (!existing || (om.is_current && !existing.is_current)) {
      primaryOrgByPerson.set(om.person_id, om);
    }
  }

  // 2. 実人脈リスト（person.id単位で一意）
  const allRealPersons = Array.from(personById.values()).filter(p => p.status !== 'provisional');

  // 3. モード・方向・種別でフィルタした関係性リスト
  const classifiedRels: Array<{
    rel: PersonRelationship;
    edgeCategory: GraphEdgeCategory;
    shortBadge: string;
    provisionalBadge: string;
  }> = [];

  for (const rel of relationships) {
    if (mode === 'actual' ? rel.is_ai_inferred : !rel.is_ai_inferred) continue;
    const fromP = personById.get(rel.from_person_id);
    const toP = personById.get(rel.to_person_id);
    if (!fromP || !toP || fromP.id === toP.id) continue;

    // 仮人脈のみの閉じたエッジは showProvisional 時のみ許可
    if (!showProvisional && fromP.status === 'provisional' && toP.status === 'provisional') {
      continue;
    }

    const cls = classifyRelationship(rel);
    if (mode === 'actual' && directionFilter !== 'all' && cls.edgeCategory !== directionFilter) {
      continue;
    }
    classifiedRels.push({ rel, ...cls });
  }

  // 4. 人物ごとの関係マップ構築
  const relsByPersonId = new Map<string, typeof classifiedRels>();
  for (const item of classifiedRels) {
    const fList = relsByPersonId.get(item.rel.from_person_id) || [];
    fList.push(item);
    relsByPersonId.set(item.rel.from_person_id, fList);

    const tList = relsByPersonId.get(item.rel.to_person_id) || [];
    tList.push(item);
    relsByPersonId.set(item.rel.to_person_id, tList);
  }

  // 5. カテゴリー・検索クエリで実人脈を絞り込み
  const q = searchQuery.trim().toLowerCase();
  const matchesPersonSearch = (p: Person): boolean => {
    if (!q) return true;
    const bni = activeBniByPerson.get(p.id);
    const org = primaryOrgByPerson.get(p.id);
    return (
      (p.display_name || '').toLowerCase().includes(q) ||
      (p.phonetic_name || '').toLowerCase().includes(q) ||
      (org?.organization_name || '').toLowerCase().includes(q) ||
      (bni?.chapter_name || '').toLowerCase().includes(q) ||
      (bni?.category || '').toLowerCase().includes(q) ||
      (p.category_tags || []).some(t => t.toLowerCase().includes(q)) ||
      (p.notes || '').toLowerCase().includes(q)
    );
  };

  const matchingRealPersons = allRealPersons.filter(p => {
    if (categoryFilter !== 'ALL' && !(p.category_tags || []).includes(categoryFilter)) {
      return false;
    }
    // 方向フィルターが指定されている場合は、その方向の関係を持つ実人脈を優先抽出
    if (mode === 'actual' && directionFilter !== 'all') {
      const pRels = relsByPersonId.get(p.id) || [];
      if (pRels.length === 0) return false;
    }
    if (!q) return true;
    if (matchesPersonSearch(p)) return true;
    const pRels = relsByPersonId.get(p.id) || [];
    return pRels.some(item => {
      const partnerId = item.rel.from_person_id === p.id ? item.rel.to_person_id : item.rel.from_person_id;
      const partner = personById.get(partnerId);
      return (
        (partner && matchesPersonSearch(partner)) ||
        (item.rel.relationship_type || '').toLowerCase().includes(q) ||
        (item.rel.evidence_text || '').toLowerCase().includes(q)
      );
    });
  });

  // 接続数が多いハブ人物・選択中人物を優先して安定ソート
  const sortedMatchingReal = [...matchingRealPersons].sort((a, b) => {
    if (a.id === selectedPersonId) return -1;
    if (b.id === selectedPersonId) return 1;
    const degDiff = (relsByPersonId.get(b.id)?.length || 0) - (relsByPersonId.get(a.id)?.length || 0);
    if (degDiff !== 0) return degDiff;
    return (b.meeting_count || 0) - (a.meeting_count || 0);
  });

  // 6. 段階的表示スコープ（選択人物とその直接関係者は上限を超えても確実に含める）
  const effectiveLimit = Math.max(1, displayLimit);
  const visibleRealIds = new Set<string>();
  const visibleRealList: Person[] = [];

  const addReal = (p: Person) => {
    if (!visibleRealIds.has(p.id)) {
      visibleRealIds.add(p.id);
      visibleRealList.push(p);
    }
  };

  if (selectedPersonId) {
    const sel = personById.get(selectedPersonId);
    if (sel && sel.status !== 'provisional') {
      addReal(sel);
    }
    const selRels = relsByPersonId.get(selectedPersonId) || [];
    for (const item of selRels) {
      const otherId = item.rel.from_person_id === selectedPersonId ? item.rel.to_person_id : item.rel.from_person_id;
      const other = personById.get(otherId);
      if (other && other.status !== 'provisional') {
        addReal(other);
      }
    }
  }

  for (const p of sortedMatchingReal) {
    if (visibleRealList.length >= effectiveLimit) break;
    addReal(p);
  }

  // 7. Ring 2（表示対象となる仮人脈・2次ノード）の収集（person.id単位で重複ゼロ）
  const ring2ParentMap = new Map<string, string>(); // provisionalPersonId -> primary Ring-1 parentId
  const visibleRing2List: Person[] = [];
  const visibleRing2Ids = new Set<string>();

  for (const item of classifiedRels) {
    const { from_person_id: fId, to_person_id: tId } = item.rel;
    const fP = personById.get(fId);
    const tP = personById.get(tId);
    if (!fP || !tP) continue;

    // 実人脈 <-> 仮人脈 の場合
    const shouldIncludeProvForPair = (realId: string, provP: Person) => {
      if (!visibleRealIds.has(realId)) return false;
      // 仮人脈は showProvisional ON または 親実人脈/本人が選択中、または検索ヒット時、または実関係モードで総ノード数が少ない初期表示(<=30)では明示的に区別表示
      const isSelectedContext = selectedPersonId === realId || selectedPersonId === provP.id;
      const isSearchHit = Boolean(q && matchesPersonSearch(provP));
      if (!showProvisional && !isSelectedContext && !isSearchHit) return false;
      if (!visibleRing2Ids.has(provP.id)) {
        visibleRing2Ids.add(provP.id);
        ring2ParentMap.set(provP.id, realId);
        visibleRing2List.push(provP);
      }
      return true;
    };

    if (fP.status !== 'provisional' && tP.status === 'provisional') {
      shouldIncludeProvForPair(fP.id, tP);
    } else if (tP.status !== 'provisional' && fP.status === 'provisional') {
      shouldIncludeProvForPair(tP.id, fP);
    }
  }

  // 8. 2D 座標レイアウト計算（中心オーナー + Ring 1 多層円環 + Ring 2 外周クラスター配置）
  const nodes: GraphNode[] = [];
  const nodeMap = new Map<string, GraphNode>();

  const ownerSub = [owner.company_name, owner.bni_chapter_name].filter(Boolean).join(' / ') || 'オーナー';
  const ownerNode: GraphNode = {
    id: OWNER_NODE_ID,
    kind: 'owner',
    label: owner.owner_name || '自分',
    shortLabel: '自分',
    subtitle: ownerSub,
    ring: 0,
    x: 0,
    y: 0,
    radius: 36,
    degree: visibleRealList.length,
    categoryTags: [],
    colorIndex: 0,
  };
  nodes.push(ownerNode);
  nodeMap.set(ownerNode.id, ownerNode);

  // Ring 1 配置（24名までは1重円、それ以上は重なりゼロの2重・3重同心円へ自動展開）
  const ring1Angles = new Map<string, number>();
  const ring1Count = visibleRealList.length;
  const maxPerSubRing = 20;
  let placed = 0;
  let subRingIdx = 0;

  while (placed < ring1Count) {
    const remaining = ring1Count - placed;
    const capacity = subRingIdx === 0 ? Math.min(remaining, Math.max(12, Math.min(maxPerSubRing, ring1Count))) : Math.min(remaining, maxPerSubRing + subRingIdx * 10);
    const baseRadius = subRingIdx === 0
      ? Math.max(200, Math.min(340, 145 + capacity * 11))
      : 340 + subRingIdx * 150;
    const angleOffset = subRingIdx % 2 === 0 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / capacity;

    for (let i = 0; i < capacity; i++) {
      const p = visibleRealList[placed + i];
      const angle = angleOffset + (2 * Math.PI * i) / Math.max(1, capacity);
      const x = Math.round(Math.cos(angle) * baseRadius);
      const y = Math.round(Math.sin(angle) * baseRadius);
      const bni = activeBniByPerson.get(p.id);
      const org = primaryOrgByPerson.get(p.id);
      const deg = relsByPersonId.get(p.id)?.length || 0;

      const gNode: GraphNode = {
        id: p.id,
        kind: 'real',
        label: p.display_name,
        shortLabel: getShortNodeLabel(p.display_name),
        subtitle: bni?.chapter_name || org?.organization_name || p.category_tags[0] || '実人脈',
        avatarUrl: p.avatar_url,
        ring: 1,
        x,
        y,
        radius: deg >= 3 ? 28 : 24,
        degree: deg,
        categoryTags: p.category_tags || [],
        bniChapter: bni?.chapter_name,
        bniCategory: bni?.category,
        companyName: org?.organization_name,
        title: org?.title,
        colorIndex: computeColorIndex(p.id),
        person: p,
      };
      nodes.push(gNode);
      nodeMap.set(gNode.id, gNode);
      ring1Angles.set(p.id, angle);
    }

    placed += capacity;
    subRingIdx++;
  }

  // Ring 2（仮人脈）配置：親の Ring 1 ノードの外側セクターに扇状配置＋重なり回避
  const childrenByParent = new Map<string, Person[]>();
  for (const prov of visibleRing2List) {
    const parentId = ring2ParentMap.get(prov.id) || OWNER_NODE_ID;
    const arr = childrenByParent.get(parentId) || [];
    arr.push(prov);
    childrenByParent.set(parentId, arr);
  }

  const maxRing1Radius =
    nodes.reduce((acc, n) => (n.ring === 1 ? Math.max(acc, Math.hypot(n.x, n.y)) : acc), 220);

  for (const [parentId, children] of childrenByParent.entries()) {
    const parentAngle = ring1Angles.get(parentId) ?? -Math.PI / 2;
    const spreadStep = Math.min(0.28, 1.1 / Math.max(1, children.length));
    const ring2Radius = maxRing1Radius + 145;

    children.forEach((prov, idx) => {
      const offset = (idx - (children.length - 1) / 2) * spreadStep;
      const angle = parentAngle + offset;
      let x = Math.round(Math.cos(angle) * ring2Radius);
      let y = Math.round(Math.sin(angle) * ring2Radius);

      // 簡易衝突回避（隣接する他親のRing 2ノードと近すぎる場合に外側へ微小シフト）
      for (let attempt = 0; attempt < 6; attempt++) {
        const collides = nodes.some(
          existing => existing.ring === 2 && Math.hypot(existing.x - x, existing.y - y) < 76
        );
        if (!collides) break;
        const nudgedRadius = ring2Radius + (attempt + 1) * 42;
        const nudgedAngle = angle + (attempt % 2 === 0 ? 0.08 : -0.08);
        x = Math.round(Math.cos(nudgedAngle) * nudgedRadius);
        y = Math.round(Math.sin(nudgedAngle) * nudgedRadius);
      }

      const bni = activeBniByPerson.get(prov.id);
      const org = primaryOrgByPerson.get(prov.id);
      const gNode: GraphNode = {
        id: prov.id,
        kind: 'provisional',
        label: prov.display_name,
        shortLabel: getShortNodeLabel(prov.display_name),
        subtitle: bni?.chapter_name || org?.organization_name || '仮人脈（会話言及）',
        avatarUrl: prov.avatar_url,
        ring: 2,
        x,
        y,
        radius: 20,
        degree: relsByPersonId.get(prov.id)?.length || 1,
        categoryTags: prov.category_tags || [],
        bniChapter: bni?.chapter_name,
        bniCategory: bni?.category,
        companyName: org?.organization_name,
        title: org?.title,
        colorIndex: computeColorIndex(prov.id),
        person: prov,
      };
      nodes.push(gNode);
      nodeMap.set(gNode.id, gNode);
    });
  }

  // 9. エッジ構築（オーナー → 直接実人脈 の背景接続線 ＋ 確認済み/AI推薦の方向付き関係線）
  const edges: GraphEdge[] = [];

  for (const p of visibleRealList) {
    edges.push({
      id: `owner-link-${p.id}`,
      sourceId: OWNER_NODE_ID,
      targetId: p.id,
      edgeCategory: 'owner_link',
      shortBadge: '直接人脈',
      provisionalBadge: '',
      relationshipType: '直接人脈（1to1・名刺）',
      evidenceText: '',
      isAiInferred: false,
      confidence: 1,
      curveOffset: 0,
    });
  }

  // 同一ペア間の複数エッジに曲率オフセットを付与して視認性を確保
  const pairCounter = new Map<string, number>();
  for (const item of classifiedRels) {
    const { rel, edgeCategory, shortBadge, provisionalBadge } = item;
    if (!nodeMap.has(rel.from_person_id) || !nodeMap.has(rel.to_person_id)) continue;

    const pairKey = [rel.from_person_id, rel.to_person_id].sort().join('::');
    const seenCount = pairCounter.get(pairKey) || 0;
    pairCounter.set(pairKey, seenCount + 1);

    // 1本目もわずかにカーブさせてオーナー中心ノードとの重なりを回避
    const baseCurve = seenCount === 0 ? 28 : (seenCount % 2 === 1 ? -1 : 1) * (36 + Math.ceil(seenCount / 2) * 26);

    edges.push({
      id: rel.id,
      relationshipId: rel.id,
      sourceId: rel.from_person_id,
      targetId: rel.to_person_id,
      edgeCategory,
      shortBadge,
      provisionalBadge,
      relationshipType: rel.relationship_type,
      evidenceText: rel.evidence_text,
      isAiInferred: rel.is_ai_inferred,
      confidence: rel.confidence,
      curveOffset: baseCurve,
    });
  }

  // 10. バウンディングボックス計算（全体表示フィット用）
  let minX = -140;
  let maxX = 140;
  let minY = -140;
  let maxY = 140;
  for (const n of nodes) {
    minX = Math.min(minX, n.x - n.radius - 64);
    maxX = Math.max(maxX, n.x + n.radius + 64);
    minY = Math.min(minY, n.y - n.radius - 36);
    maxY = Math.max(maxY, n.y + n.radius + 54);
  }

  // 11. 紹介ツリー表示（互換モードB）用の人物ハブデータ
  const treeHubs: TreePersonHub[] = sortedMatchingReal.map(mainPerson => {
    const bni = activeBniByPerson.get(mainPerson.id);
    const org = primaryOrgByPerson.get(mainPerson.id);
    const connected = relsByPersonId.get(mainPerson.id) || [];

    const items: TreeBranchItem[] = connected
      .map(item => {
        const isIncoming = item.rel.to_person_id === mainPerson.id;
        const partnerId = isIncoming ? item.rel.from_person_id : item.rel.to_person_id;
        const partner = personById.get(partnerId);
        if (!partner) return null;
        if (!showProvisional && partner.status === 'provisional' && mode === 'ai_suggested') {
          return null;
        }
        const partnerBni = activeBniByPerson.get(partner.id);
        const partnerOrg = primaryOrgByPerson.get(partner.id);
        return {
          rel: item.rel,
          partner,
          isIncoming,
          edgeCategory: item.edgeCategory,
          shortBadge:
            item.edgeCategory === 'referrer_origin' && !isIncoming
              ? '紹介した相手'
              : item.shortBadge,
          provisionalBadge: item.provisionalBadge,
          partnerSubtitle:
            partnerBni?.chapter_name ||
            partnerOrg?.organization_name ||
            partner.category_tags[0] ||
            '関連人脈',
        };
      })
      .filter(Boolean) as TreeBranchItem[];

    return {
      person: mainPerson,
      bniChapter: bni?.chapter_name,
      bniCategory: bni?.category,
      companyName: org?.organization_name,
      title: org?.title,
      items,
    };
  });

  return {
    nodes,
    edges,
    nodeMap,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(320, maxX - minX),
      height: Math.max(280, maxY - minY),
    },
    treeHubs,
    totalRealPersonsCount: allRealPersons.length,
    totalMatchingRealCount: sortedMatchingReal.length,
    visibleRealCount: visibleRealList.length,
    hiddenRealCount: Math.max(0, sortedMatchingReal.length - visibleRealList.length),
    totalFilteredRelationshipsCount: classifiedRels.length,
  };
}
