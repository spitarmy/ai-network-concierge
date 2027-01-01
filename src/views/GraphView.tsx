import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Plus,
  Trash2,
  X,
  Link as LinkIcon,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  ChevronRight,
  Building2,
  Award,
  Network,
  GitBranch,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Scan,
  Crosshair,
  Filter,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Info,
} from 'lucide-react';
import { store } from '../services/store';
import { UserAvatar } from '../components/UserAvatar';
import {
  OWNER_NODE_ID,
  GraphEdgeCategory,
  GraphDirectionFilter,
  GraphNode,
  buildUnifiedGraphModel,
} from '../services/graphLayoutEngine';

interface GraphViewProps {
  onSelectPerson: (personId: string) => void;
  isSimpleMode?: boolean;
}

const AVATAR_FILL_COLORS = [
  '#2563EB', // blue
  '#059669', // emerald
  '#7C3AED', // violet
  '#D97706', // amber
  '#0284C7', // sky
  '#E11D48', // rose
  '#0D9488', // teal
  '#4F46E5', // indigo
];

const EDGE_COLORS: Record<GraphEdgeCategory | 'owner_link', string> = {
  receive_intro: '#D97706', // amber-600
  give_intro: '#0284C7', // sky-600
  referrer_origin: '#059669', // emerald-600
  collaboration: '#0D9488', // teal-600
  ai_synergy: '#6366F1', // indigo-500
  owner_link: '#94A3B8', // slate-400
};

function computeQuadraticEdgePath(
  source: GraphNode,
  target: GraphNode,
  curveOffset: number
): { pathD: string; midX: number; midY: number } {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  // 矢印が相手ノードの円周外縁に綺麗に刺さるようオフセット
  const startPad = source.radius + 3;
  const endPad = target.radius + 8;
  const sx = source.x + ux * startPad;
  const sy = source.y + uy * startPad;
  const ex = target.x - ux * endPad;
  const ey = target.y - uy * endPad;

  const mx = (sx + ex) / 2;
  const my = (sy + ey) / 2;
  // 法線方向へ緩やかにカーブ
  const nx = -uy;
  const ny = ux;
  const cx = mx + nx * curveOffset;
  const cy = my + ny * curveOffset;

  // 2次ベジェ曲線の中点 t=0.5
  const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;

  return {
    pathD: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    midX,
    midY,
  };
}

export const GraphView: React.FC<GraphViewProps> = ({
  onSelectPerson,
  isSimpleMode = false,
}) => {
  // 表示モード（A: ネットワーク表示 / B: 紹介ツリー表示）
  const [viewMode, setViewMode] = useState<'network' | 'tree'>('network');
  // 関係データモード（既存維持：確認済み実関係 / AI推薦シナジー）
  const [relMode, setRelMode] = useState<'actual' | 'ai_suggested'>('actual');

  // フィルター状態
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [directionFilter, setDirectionFilter] = useState<GraphDirectionFilter>('all');
  const [showProvisional, setShowProvisional] = useState<boolean>(true);
  const [displayLimit, setDisplayLimit] = useState<number>(24);
  const [showAllTreeBranches, setShowAllTreeBranches] = useState<boolean>(false);
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState<Record<string, boolean>>({});
  const [refreshKey, setRefreshKey] = useState(0);

  // 選択状態（詳細パネル・強調表示用）
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  // 2D ネットワークキャンバスのズーム・パン・全画面状態
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 800, h: 520 });

  // 手動関係追加モーダル（既存ロジック再利用）
  const [isAddRelModalOpen, setIsAddRelModalOpen] = useState(false);
  const [fromPersonId, setFromPersonId] = useState('');
  const [toPersonId, setToPersonId] = useState('');
  const [relType, setRelType] = useState('相手から紹介してもらう（先方 → 自分へ紹介予定）');
  const [evidenceText, setEvidenceText] = useState('');

  // 既存ストアから全データ取得（AI API呼び出しゼロ）
  const owner = store.getCurrentOwnerProfile();
  const allPersons = store.getPersons();
  const categories = store.getCategories();
  const allActualRels = useMemo(() => store.getRelationships('actual'), [refreshKey, allPersons.length]);
  const allAiRels = useMemo(() => store.getRelationships('ai_suggested'), [refreshKey, allPersons.length]);
  const allRelationships = useMemo(() => [...allActualRels, ...allAiRels], [allActualRels, allAiRels]);

  const allBniMemberships = useMemo(
    () => allPersons.flatMap(p => store.getBNIMembershipsForPerson(p.id)),
    [allPersons, refreshKey]
  );
  const allOrgMemberships = useMemo(
    () => allPersons.flatMap(p => store.getOrgMembershipsForPerson(p.id)),
    [allPersons, refreshKey]
  );

  const provisionalCount = useMemo(
    () => allPersons.filter(p => p.status === 'provisional').length,
    [allPersons]
  );

  // 統合グラフモデル（人物ID単位統合・重複排除・方向一致）
  const graphModel = useMemo(
    () =>
      buildUnifiedGraphModel({
        owner,
        persons: allPersons,
        relationships: allRelationships,
        bniMemberships: allBniMemberships,
        orgMemberships: allOrgMemberships,
        mode: relMode,
        categoryFilter: isSimpleMode ? 'ALL' : categoryFilter,
        directionFilter: isSimpleMode || relMode === 'ai_suggested' ? 'all' : directionFilter,
        searchQuery,
        showProvisional,
        selectedPersonId: selectedNodeId && selectedNodeId !== OWNER_NODE_ID ? selectedNodeId : null,
        displayLimit,
      }),
    [
      owner,
      allPersons,
      allRelationships,
      allBniMemberships,
      allOrgMemberships,
      relMode,
      categoryFilter,
      directionFilter,
      searchQuery,
      showProvisional,
      selectedNodeId,
      displayLimit,
      isSimpleMode,
    ]
  );

  // SVG描画領域の実サイズを正確に計測（PC/タブレット/スマホのFit計算を誤差ゼロ化）
  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el || viewMode !== 'network') return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSvgSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [viewMode, isFullscreen, selectedNodeId, selectedEdgeId]);

  // 最新のバウンディングボックスと描画サイズをref保持し、zoom/pan再描画時に自動フィットが誤発火しないようにする
  const fitMetricsRef = useRef({ bounds: graphModel.bounds, w: svgSize.w, h: svgSize.h });
  fitMetricsRef.current = { bounds: graphModel.bounds, w: svgSize.w, h: svgSize.h };

  // 全体表示フィット計算（安定したコールバック参照を維持）
  const handleFitToView = useCallback(() => {
    const el = svgContainerRef.current;
    const rect = el?.getBoundingClientRect();
    const { bounds, w, h } = fitMetricsRef.current;
    const viewW = Math.max(280, rect?.width || w);
    const viewH = Math.max(300, rect?.height || h);
    // 下部フローティングツールバー分の余白も考慮して全ノードを綺麗に収める
    const scaleX = (viewW - 36) / bounds.width;
    const scaleY = (viewH - 76) / bounds.height;
    const fitZoom = Math.max(0.32, Math.min(1.2, Math.min(scaleX, scaleY)));
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    setZoom(Number(fitZoom.toFixed(2)));
    setPan({ x: Math.round(-centerX * fitZoom), y: Math.round(-centerY * fitZoom - 14) });
  }, []);

  // 自分を中心に戻す
  const handleCenterOnOwner = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setZoom(0.95);
    setPan({ x: 0, y: 0 });
  }, []);

  // 初回表示・モード切替・全画面切替・表示人数変更時のみ自動フィット（ズーム・ドラッグ操作を上書きしない）
  useEffect(() => {
    if (viewMode === 'network') {
      const timer = setTimeout(() => handleFitToView(), 60);
      return () => clearTimeout(timer);
    }
  }, [viewMode, relMode, isFullscreen, displayLimit, graphModel.visibleRealCount, handleFitToView]);

  // Escキーで全画面解除
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  // 選択中ノード・エッジおよび強調セットの計算
  const selectedNode = selectedNodeId ? graphModel.nodeMap.get(selectedNodeId) || null : null;
  const selectedEdge = selectedEdgeId ? graphModel.edges.find(e => e.id === selectedEdgeId) || null : null;

  const highlightedNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (selectedNodeId) {
      set.add(selectedNodeId);
      for (const e of graphModel.edges) {
        if (e.sourceId === selectedNodeId) set.add(e.targetId);
        if (e.targetId === selectedNodeId) set.add(e.sourceId);
      }
    } else if (selectedEdge) {
      set.add(selectedEdge.sourceId);
      set.add(selectedEdge.targetId);
    }
    return set;
  }, [selectedNodeId, selectedEdge, graphModel.edges]);

  const highlightedEdgeIds = useMemo(() => {
    const set = new Set<string>();
    if (selectedNodeId) {
      for (const e of graphModel.edges) {
        if (e.sourceId === selectedNodeId || e.targetId === selectedNodeId) {
          set.add(e.id);
        }
      }
    } else if (selectedEdge) {
      set.add(selectedEdge.id);
    }
    return set;
  }, [selectedNodeId, selectedEdge, graphModel.edges]);

  const hasSelection = Boolean(selectedNodeId || selectedEdgeId);

  // 選択中人物の関連エッジ詳細（詳細パネル用）
  const selectedNodeEdges = useMemo(() => {
    if (!selectedNode || selectedNode.kind === 'owner') return [];
    return graphModel.edges
      .filter(
        e =>
          e.edgeCategory !== 'owner_link' &&
          (e.sourceId === selectedNode.id || e.targetId === selectedNode.id)
      )
      .map(e => {
        const isOutgoing = e.sourceId === selectedNode.id;
        const partnerId = isOutgoing ? e.targetId : e.sourceId;
        const partnerNode = graphModel.nodeMap.get(partnerId);
        const partnerPerson = partnerNode?.person || store.getPersonById(partnerId);
        return { edge: e, isOutgoing, partnerId, partnerName: partnerPerson?.display_name || '不明', partnerStatus: partnerPerson?.status };
      });
  }, [selectedNode, graphModel.edges, graphModel.nodeMap]);

  // ドラッグパン操作
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-graph-interactive="true"]')) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDragging) {
      setIsDragging(false);
      dragStartRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom(prev => Number(Math.max(0.3, Math.min(2.6, prev * factor)).toFixed(2)));
  };

  // 手動関係追加モーダル制御（既存機能再利用）
  const openAddRelForPerson = (defaultFromId?: string) => {
    const firstId = defaultFromId || allPersons.find(p => p.status !== 'provisional')?.id || allPersons[0]?.id || '';
    const secondId = allPersons.find(p => p.id !== firstId)?.id || '';
    setFromPersonId(firstId);
    setToPersonId(secondId);
    setIsAddRelModalOpen(true);
  };

  const handleCreateRelationship = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) {
      alert('異なる2名の人脈を選択してください');
      return;
    }
    store.createRelationship({
      from_person_id: fromPersonId,
      to_person_id: toPersonId,
      relationship_type: relType,
      is_ai_inferred: relMode === 'ai_suggested',
      evidence_text:
        evidenceText.trim() ||
        (relType.includes('紹介') ? '直接紹介による繋がり' : '共同プロジェクト・同席面談'),
    });
    setIsAddRelModalOpen(false);
    setEvidenceText('');
    setRefreshKey(k => k + 1);
  };

  const handleDeleteRelationship = (relId: string) => {
    if (confirm('この関係性を削除しますか？')) {
      store.deleteRelationship(relId);
      if (selectedEdgeId === relId) setSelectedEdgeId(null);
      setRefreshKey(k => k + 1);
    }
  };

  const connectedTreeHubs = useMemo(
    () => graphModel.treeHubs.filter(h => h.items.length > 0),
    [graphModel.treeHubs]
  );
  const standaloneTreeHubs = useMemo(
    () => graphModel.treeHubs.filter(h => h.items.length === 0),
    [graphModel.treeHubs]
  );
  const visibleTreeHubs = showAllTreeBranches ? connectedTreeHubs : connectedTreeHubs.slice(0, 12);

  // 検索候補クイックジャンプ（最大6件）
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allPersons
      .filter(
        p =>
          p.status !== 'deleted' &&
          (p.display_name.toLowerCase().includes(q) ||
            (p.phonetic_name || '').toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [allPersons, searchQuery]);

  const badgeToneClass = (cat: GraphEdgeCategory) => {
    switch (cat) {
      case 'receive_intro':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-600/50';
      case 'give_intro':
        return 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300/80 dark:border-sky-600/50';
      case 'referrer_origin':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-600/50';
      case 'ai_synergy':
        return 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300/80 dark:border-indigo-600/50';
      default:
        return 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border-teal-300/80 dark:border-teal-600/50';
    }
  };

  const renderEdgeIcon = (cat: GraphEdgeCategory, sizeClass = 'w-3 h-3') => {
    if (cat === 'ai_synergy') return <Sparkles className={`${sizeClass} shrink-0`} />;
    if (cat === 'give_intro') return <ArrowRight className={`${sizeClass} shrink-0`} />;
    if (cat === 'receive_intro' || cat === 'referrer_origin') return <ArrowLeft className={`${sizeClass} shrink-0`} />;
    return <ArrowLeftRight className={`${sizeClass} shrink-0`} />;
  };

  // 詳細パネルコンポーネント（ノード選択またはエッジ選択時のみ表示）
  const renderDetailPanel = () => {
    if (!selectedNode && !selectedEdge) return null;

    if (selectedEdge) {
      const fromNode = graphModel.nodeMap.get(selectedEdge.sourceId);
      const toNode = graphModel.nodeMap.get(selectedEdge.targetId);
      const cat = selectedEdge.edgeCategory === 'owner_link' ? 'collaboration' : selectedEdge.edgeCategory;
      return (
        <div
          data-testid="graph-detail-panel"
          className="rounded-2xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder p-4 shadow-lg space-y-3 animate-fadeIn"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeToneClass(cat)}`}>
                {renderEdgeIcon(cat)}
                <span>{selectedEdge.shortBadge}</span>
              </span>
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] break-words">
                {selectedEdge.relationshipType}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEdgeId(null)}
              className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
              aria-label="詳細を閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-apple-border/70 dark:border-apple-darkBorder space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (fromNode && fromNode.kind !== 'owner') {
                    setSelectedEdgeId(null);
                    setSelectedNodeId(fromNode.id);
                  }
                }}
                className="font-bold text-apple-blue hover:underline truncate"
              >
                {fromNode?.label || '起点'}
              </button>
              <ArrowRight className="w-4 h-4 text-neutral-400 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  if (toNode && toNode.kind !== 'owner') {
                    setSelectedEdgeId(null);
                    setSelectedNodeId(toNode.id);
                  }
                }}
                className="font-bold text-apple-blue hover:underline truncate"
              >
                {toNode?.label || '相手'}
              </button>
            </div>
            <div className="text-[11px] text-neutral-500">
              {selectedEdge.isAiInferred ? '※AI推薦候補（未確定）' : '確認済みの関係記録'}
            </div>
          </div>

          {selectedEdge.evidenceText && (
            <div className="text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-900/60 p-3 rounded-xl border border-apple-border/60 dark:border-apple-darkBorder leading-relaxed">
              <div className="text-[10px] font-bold text-neutral-400 mb-1">根拠・メモ</div>
              {selectedEdge.evidenceText}
            </div>
          )}

          {selectedEdge.relationshipId && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => handleDeleteRelationship(selectedEdge.relationshipId!)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>この関係線を削除</span>
              </button>
            </div>
          )}
        </div>
      );
    }

    if (!selectedNode) return null;

    if (selectedNode.kind === 'owner') {
      return (
        <div
          data-testid="graph-detail-panel"
          className="rounded-2xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder p-4 shadow-lg space-y-3 animate-fadeIn"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-apple-blue/10 text-apple-blue dark:text-apple-darkBlue mb-1">
                中心ハブ（自分）
              </span>
              <h3 className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">{selectedNode.label}</h3>
              <p className="text-xs text-neutral-500 mt-0.5">{selectedNode.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-apple-border/60 dark:border-apple-darkBorder">
              <div className="text-[10px] text-neutral-400">表示中の実人脈</div>
              <div className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {graphModel.visibleRealCount}名
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-apple-border/60 dark:border-apple-darkBorder">
              <div className="text-[10px] text-neutral-400">関係エッジ数</div>
              <div className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {graphModel.totalFilteredRelationshipsCount}件
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        data-testid="graph-detail-panel"
        className="rounded-2xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder p-4 shadow-lg space-y-3.5 animate-fadeIn"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar name={selectedNode.label} avatarUrl={selectedNode.avatarUrl} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                  {selectedNode.label}
                </h3>
                {selectedNode.kind === 'provisional' ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 border border-amber-300/70 dark:border-amber-700">
                    仮人脈
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    実人脈
                  </span>
                )}
              </div>
              {selectedNode.companyName && (
                <div className="text-xs text-neutral-600 dark:text-neutral-300 flex items-center gap-1 mt-0.5">
                  <Building2 className="w-3 h-3 text-neutral-400 shrink-0" />
                  <span className="truncate">
                    {selectedNode.companyName}
                    {selectedNode.title ? ` (${selectedNode.title})` : ''}
                  </span>
                </div>
              )}
              {selectedNode.bniChapter && (
                <div className="text-[11px] text-apple-blue dark:text-apple-darkBlue font-medium flex items-center gap-1 mt-0.5">
                  <Award className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {selectedNode.bniChapter}
                    {selectedNode.bniCategory ? ` / ${selectedNode.bniCategory}` : ''}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedNodeId(null)}
            className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
            aria-label="詳細を閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* アクションボタン */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectPerson(selectedNode.id)}
            className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-apple-blue dark:bg-apple-darkBlue text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs hover:opacity-90 transition-opacity"
          >
            <span>人物カルテを開く</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openAddRelForPerson(selectedNode.id)}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold flex items-center gap-1 transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>結線</span>
          </button>
        </div>

        {/* 関連する紹介・協業リスト */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-neutral-500 flex items-center justify-between">
            <span>この人物の繋がり ({selectedNodeEdges.length}件)</span>
            {relMode === 'ai_suggested' && (
              <span className="text-[10px] text-indigo-500 font-semibold">AI推薦候補</span>
            )}
          </div>

          {selectedNodeEdges.length === 0 ? (
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-dashed border-apple-border dark:border-apple-darkBorder text-xs text-neutral-500">
              現在のフィルター条件では他の人脈との結線がありません。
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
              {selectedNodeEdges.map(({ edge, isOutgoing, partnerId, partnerName, partnerStatus }) => {
                const cat = edge.edgeCategory === 'owner_link' ? 'collaboration' : edge.edgeCategory;
                return (
                  <div
                    key={edge.id}
                    className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-apple-border/70 dark:border-apple-darkBorder space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeToneClass(cat)}`}>
                        {renderEdgeIcon(cat, 'w-2.5 h-2.5')}
                        <span>{edge.shortBadge}</span>
                      </span>
                      {edge.relationshipId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRelationship(edge.relationshipId!)}
                          className="p-1 text-neutral-400 hover:text-red-500 rounded"
                          title="この関係線を削除"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(partnerId)}
                        className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-apple-blue text-left flex items-center gap-1 min-w-0"
                      >
                        <span className="text-[10px] text-neutral-400 shrink-0">
                          {isOutgoing ? '→' : '←'}
                        </span>
                        <span className="truncate">{partnerName}</span>
                        {partnerStatus === 'provisional' && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 shrink-0">
                            仮
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPerson(partnerId)}
                        className="text-[10px] text-apple-blue font-semibold hover:underline shrink-0"
                      >
                        カルテ
                      </button>
                    </div>

                    <div className="text-[11px] text-neutral-600 dark:text-neutral-300 leading-snug">
                      {edge.relationshipType}
                    </div>
                    {edge.evidenceText && (
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 leading-relaxed pt-1 border-t border-apple-border/50 dark:border-apple-darkBorder/50">
                        根拠: {edge.evidenceText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const containerRootClass = isFullscreen
    ? 'fixed inset-0 z-50 bg-apple-bg dark:bg-apple-darkBg p-3 sm:p-5 flex flex-col overflow-hidden'
    : 'p-3 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-4 sm:space-y-5 pb-28 animate-fadeIn';

  return (
    <div key={refreshKey} className={containerRootClass}>
      {/* 1. ヘッダー & 表示モード切替（ネットワーク表示 / 紹介ツリー表示） */}
      <div className="flex flex-col gap-3 shrink-0">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
              <Network className="w-5 h-5 text-apple-blue shrink-0" />
              <span>人脈相関図</span>
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5 leading-relaxed">
              {viewMode === 'network'
                ? '自分を中心に実人脈と紹介・協業の繋がりを俯瞰表示（ノードをクリックで詳細を表示）'
                : '人物ごとの紹介経緯・協業ルートを階層ツリーで確認（横はみ出し防止・テーマ連動）'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* A: ネットワーク表示 / B: 紹介ツリー表示 切替 */}
            <div
              className="inline-flex p-1 rounded-xl bg-neutral-200/70 dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder"
              role="tablist"
              aria-label="相関図の表示モード"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'network'}
                onClick={() => setViewMode('network')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  viewMode === 'network'
                    ? 'bg-white dark:bg-neutral-900 text-apple-blue dark:text-apple-darkBlue shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                <span>ネットワーク表示</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'tree'}
                onClick={() => {
                  setIsFullscreen(false);
                  setViewMode('tree');
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  viewMode === 'tree'
                    ? 'bg-white dark:bg-neutral-900 text-apple-blue dark:text-apple-darkBlue shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>紹介ツリー表示</span>
              </button>
            </div>

            {allPersons.length >= 2 && (
              <button
                type="button"
                onClick={() => openAddRelForPerson(selectedNode && selectedNode.kind !== 'owner' ? selectedNode.id : undefined)}
                className="shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-apple-blue dark:bg-apple-darkBlue text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs hover:opacity-90 active:scale-95 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>関係を追加</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. 既存2モード切替：確認済み実関係 / AI推薦シナジー */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-neutral-200/70 dark:bg-neutral-800/90 border border-apple-border dark:border-apple-darkBorder">
          <button
            type="button"
            onClick={() => {
              setRelMode('actual');
              setSelectedEdgeId(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
              relMode === 'actual'
                ? 'bg-white dark:bg-neutral-900 text-[#1D1D1F] dark:text-[#F5F5F7] shadow-xs'
                : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
            }`}
          >
            <ShieldCheck className={`w-4 h-4 shrink-0 ${relMode === 'actual' ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'}`} />
            <span>確認済み実関係</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                relMode === 'actual'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'bg-neutral-300/60 dark:bg-neutral-700 text-neutral-500'
              }`}
            >
              {allActualRels.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRelMode('ai_suggested');
              setSelectedEdgeId(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
              relMode === 'ai_suggested'
                ? 'bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
            }`}
          >
            <Sparkles className={`w-4 h-4 shrink-0 ${relMode === 'ai_suggested' ? 'text-indigo-500' : 'text-neutral-400'}`} />
            <span>AI推薦シナジー</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                relMode === 'ai_suggested'
                  ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold'
                  : 'bg-neutral-300/60 dark:bg-neutral-700 text-neutral-500'
              }`}
            >
              {allAiRels.length}
            </span>
          </button>
        </div>

        {/* 3. 検索欄（十分な幅を確保） & 各種フィルター（横スクロール依存を解消） */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {/* 人物検索入力（最低幅確保・即フォーカス候補付き） */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="氏名・ふりがな・会社名・チャプター・紹介根拠で検索..."
              className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder text-xs sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-600"
                aria-label="検索をクリア"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* 検索クイックフォーカス候補 */}
            {searchSuggestions.length > 0 && viewMode === 'network' && (
              <div className="absolute z-30 left-0 right-0 mt-1 rounded-2xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder shadow-xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800">
                {searchSuggestions.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedEdgeId(null);
                      setSelectedNodeId(p.id);
                      setSearchQuery('');
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[40px] text-left text-xs hover:bg-apple-blue/8 dark:hover:bg-apple-darkBlue/15 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <UserAvatar name={p.display_name} avatarUrl={p.avatar_url} size="sm" />
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">{p.display_name}</span>
                      {p.status === 'provisional' && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 shrink-0">
                          仮人脈
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-apple-blue font-semibold shrink-0">強調表示</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* フィルターコントロール群（シンプルモードでは最小構成へ整理） */}
          {!isSimpleMode && (
            <div className="flex flex-wrap items-center gap-2">
              {/* 人物カテゴリーフィルター */}
              <div className="relative flex items-center">
                <Filter className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 pointer-events-none" />
                <select
                  aria-label="人物カテゴリーフィルター"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[42px] pl-8 pr-7 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
                >
                  <option value="ALL">全カテゴリー ({graphModel.totalRealPersonsCount})</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              {/* 紹介方向・種別フィルター（実関係モード時） */}
              {relMode === 'actual' && (
                <select
                  aria-label="紹介方向・種別フィルター"
                  value={directionFilter}
                  onChange={(e) => setDirectionFilter(e.target.value as GraphDirectionFilter)}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-apple-blue/40"
                >
                  <option value="all">全方向・全種別</option>
                  <option value="referrer_origin">← 紹介元のみ</option>
                  <option value="receive_intro">← 相手から紹介</option>
                  <option value="give_intro">→ こちらが紹介</option>
                  <option value="collaboration">⇄ 協業・同チャプター</option>
                </select>
              )}

              {/* 仮人脈の表示切替 */}
              {provisionalCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowProvisional(prev => !prev)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                    showProvisional
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                      : 'bg-white dark:bg-[#1C1C1E] text-neutral-600 dark:text-neutral-400 border-apple-border dark:border-apple-darkBorder'
                  }`}
                >
                  {showProvisional ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>仮人脈 ({provisionalCount})</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* モードA：2D ネットワーク表示（ライト/ダーク完全連動・人物ID統合・ズーム/パン） */}
      {/* ===================================================================== */}
      {viewMode === 'network' && (
        <div
          className={`flex flex-col lg:flex-row gap-4 ${
            isFullscreen ? 'flex-1 min-h-0' : ''
          }`}
        >
          {/* キャンバス領域 */}
          <div
            className={`relative w-full lg:flex-1 min-w-0 rounded-3xl bg-white dark:bg-[#161618] border border-apple-border dark:border-apple-darkBorder shadow-sm overflow-hidden flex flex-col ${
              isFullscreen ? 'flex-1 h-full' : 'h-[470px] sm:h-[540px] lg:h-[600px]'
            }`}
          >
            {/* 上部ステータス＆凡例バー（ライト・ダーク対応） */}
            <div className="px-3.5 py-2.5 border-b border-apple-border/70 dark:border-apple-darkBorder bg-neutral-50/90 dark:bg-[#1C1C1E]/90 backdrop-blur-sm flex flex-wrap items-center justify-between gap-2 text-[11px] z-10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  表示中: 実人脈 {graphModel.visibleRealCount}/{graphModel.totalMatchingRealCount}名・関係 {graphModel.totalFilteredRelationshipsCount}件
                </span>
                {graphModel.hiddenRealCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setDisplayLimit(prev => prev + 30)}
                    className="px-2 py-0.5 rounded-lg bg-apple-blue/10 hover:bg-apple-blue/20 text-apple-blue dark:text-apple-darkBlue font-bold transition-colors"
                  >
                    ＋表示範囲を広げる（残り{graphModel.hiddenRealCount}名）
                  </button>
                )}
              </div>

              {!isSimpleMode && (
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-neutral-600 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-apple-blue inline-block" />
                    <span>実人脈</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full border-2 border-dashed border-amber-500 inline-block" />
                    <span>仮人脈</span>
                  </span>
                  {relMode === 'actual' ? (
                    <>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3.5 h-0.5 bg-emerald-600 inline-block" />
                        <span>紹介元</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3.5 h-0.5 bg-amber-600 inline-block" />
                        <span>相手から紹介</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3.5 h-0.5 bg-sky-600 inline-block" />
                        <span>こちらから紹介</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-3.5 h-0.5 bg-teal-600 inline-block" />
                        <span>協業</span>
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                      <span className="w-4 border-t-2 border-dashed border-indigo-500 inline-block" />
                      <span>AI推薦シナジー（未確定）</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* インタラクティブ SVG 2D グラフ */}
            <div ref={svgContainerRef} className="relative flex-1 w-full min-h-0 overflow-hidden">
              <svg
                data-testid="network-graph-svg"
                className={`w-full h-full select-none touch-none ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheelZoom}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest('[data-graph-interactive="true"]')) {
                    setSelectedNodeId(null);
                    setSelectedEdgeId(null);
                  }
                }}
              >
                <defs>
                  {/* 控えめなApple風ドットグリッド */}
                  <pattern id="graph-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle cx="2" cy="2" r="1" className="fill-neutral-200 dark:fill-neutral-800" />
                  </pattern>

                  {/* 方向矢印マーカー（関係種別ごとに色分け） */}
                  {(['receive_intro', 'give_intro', 'referrer_origin', 'collaboration', 'ai_synergy'] as GraphEdgeCategory[]).map(cat => (
                    <marker
                      key={cat}
                      id={`arrow-${cat}`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6.5"
                      markerHeight="6.5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.2 L 8.5 5 L 0 8.8 z" fill={EDGE_COLORS[cat]} />
                    </marker>
                  ))}

                  {/* アバター円形クリップパス */}
                  {graphModel.nodes.map(node =>
                    node.avatarUrl ? (
                      <clipPath key={`clip-${node.id}`} id={`clip-avatar-${node.id}`}>
                        <circle cx={node.x} cy={node.y} r={node.radius - 2} />
                      </clipPath>
                    ) : null
                  )}
                </defs>

                {/* 背景ドットグリッド */}
                <rect width="100%" height="100%" fill="url(#graph-dot-grid)" />

                {/* ズーム・パン変換グループ（中央基準） */}
                <g
                  transform={`translate(${pan.x} ${pan.y})`}
                  style={{ transformOrigin: '50% 50%' }}
                >
                  <g
                    transform={`translate(${Math.round(svgSize.w / 2)} ${Math.round(svgSize.h / 2)}) scale(${zoom})`}
                  >
                    {/* 1. オーナー直接接続線（控えめな背景ガイド） */}
                    {graphModel.edges
                      .filter(e => e.edgeCategory === 'owner_link')
                      .map(edge => {
                        const s = graphModel.nodeMap.get(edge.sourceId);
                        const t = graphModel.nodeMap.get(edge.targetId);
                        if (!s || !t) return null;
                        const isDimmed = hasSelection && !highlightedEdgeIds.has(edge.id);
                        return (
                          <line
                            key={edge.id}
                            x1={s.x}
                            y1={s.y}
                            x2={t.x}
                            y2={t.y}
                            className="stroke-neutral-200 dark:stroke-neutral-700/80"
                            strokeWidth={isDimmed ? 1 : 1.5}
                            strokeOpacity={isDimmed ? 0.25 : 0.75}
                          />
                        );
                      })}

                    {/* 2. 確認済み実関係・AI推薦シナジーの方向付き曲線エッジ */}
                    {graphModel.edges
                      .filter(e => e.edgeCategory !== 'owner_link')
                      .map(edge => {
                        const s = graphModel.nodeMap.get(edge.sourceId);
                        const t = graphModel.nodeMap.get(edge.targetId);
                        if (!s || !t) return null;
                        const cat = edge.edgeCategory as GraphEdgeCategory;
                        const { pathD, midX, midY } = computeQuadraticEdgePath(s, t, edge.curveOffset);
                        const isHighlighted = highlightedEdgeIds.has(edge.id);
                        const isDimmed = hasSelection && !isHighlighted;
                        const color = EDGE_COLORS[cat];

                        return (
                          <g
                            key={edge.id}
                            data-testid={`graph-edge-${edge.id}`}
                            data-source-id={edge.sourceId}
                            data-target-id={edge.targetId}
                            data-graph-interactive="true"
                            className="cursor-pointer"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setSelectedNodeId(null);
                              setSelectedEdgeId(edge.id === selectedEdgeId ? null : edge.id);
                            }}
                          >
                            {/* クリックしやすい透明ヒット領域 */}
                            <path d={pathD} fill="none" stroke="transparent" strokeWidth={16} />
                            {/* 実描画ライン（AI推薦は破線、確認済み実関係は実線） */}
                            <path
                              d={pathD}
                              fill="none"
                              stroke={color}
                              strokeWidth={isHighlighted ? 3 : 2}
                              strokeDasharray={edge.isAiInferred ? '6 4' : undefined}
                              strokeOpacity={isDimmed ? 0.16 : isHighlighted ? 1 : 0.85}
                              markerEnd={`url(#arrow-${cat})`}
                            />
                            {/* 短縮ラベルは選択/強調時のみ表示し通常時の文字被りを排除 */}
                            {isHighlighted && (
                              <g transform={`translate(${midX}, ${midY})`}>
                                <rect
                                  x={-46}
                                  y={-11}
                                  width={92}
                                  height={22}
                                  rx={11}
                                  fill={color}
                                  fillOpacity={0.95}
                                />
                                <text
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  className="fill-white text-[9px] font-bold pointer-events-none"
                                >
                                  {edge.shortBadge.slice(0, 8)}
                                </text>
                              </g>
                            )}
                          </g>
                        );
                      })}

                    {/* 3. 円形ノード群（中心オーナー + 実人脈 + 仮人脈） */}
                    {graphModel.nodes.map(node => {
                      const isSelected = selectedNodeId === node.id;
                      const isHighlighted = highlightedNodeIds.has(node.id);
                      const isDimmed = hasSelection && !isHighlighted;
                      const fillColor =
                        node.kind === 'owner'
                          ? '#007AFF'
                          : node.kind === 'provisional'
                            ? '#F59E0B'
                            : AVATAR_FILL_COLORS[node.colorIndex % AVATAR_FILL_COLORS.length];

                      const displayNameShort =
                        node.label.length > 10 ? `${node.label.slice(0, 9)}…` : node.label;

                      return (
                        <g
                          key={node.id}
                          data-testid={`graph-node-${node.id}`}
                          data-node-kind={node.kind}
                          data-graph-interactive="true"
                          className="cursor-pointer transition-opacity duration-200"
                          style={{ opacity: isDimmed ? 0.22 : 1 }}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSelectedEdgeId(null);
                            setSelectedNodeId(node.id === selectedNodeId ? null : node.id);
                          }}
                          onDoubleClick={(ev) => {
                            ev.stopPropagation();
                            if (node.kind !== 'owner') {
                              onSelectPerson(node.id);
                            }
                          }}
                        >
                          {/* 選択時の控えめなフォーカスリング */}
                          {isSelected && (
                            <circle
                              cx={node.x}
                              cy={node.y}
                              r={node.radius + 7}
                              fill="none"
                              stroke={node.kind === 'provisional' ? '#D97706' : '#007AFF'}
                              strokeWidth={2.5}
                              strokeOpacity={0.65}
                            />
                          )}

                          {/* 外枠リング（仮人脈は破線で実人脈と明確に差別化） */}
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={node.radius}
                            fill={node.kind === 'provisional' ? '#FEF3C7' : fillColor}
                            className={
                              node.kind === 'provisional'
                                ? 'dark:fill-amber-950/80 stroke-amber-500'
                                : node.kind === 'owner'
                                  ? 'stroke-white dark:stroke-neutral-900'
                                  : 'stroke-white dark:stroke-neutral-900'
                            }
                            strokeWidth={node.kind === 'owner' ? 3.5 : 2.5}
                            strokeDasharray={node.kind === 'provisional' ? '4 3' : undefined}
                          />

                          {/* プロフィール画像 or 氏名イニシャル */}
                          {node.avatarUrl ? (
                            <image
                              href={node.avatarUrl}
                              x={node.x - (node.radius - 2)}
                              y={node.y - (node.radius - 2)}
                              width={(node.radius - 2) * 2}
                              height={(node.radius - 2) * 2}
                              preserveAspectRatio="xMidYMid slice"
                              clipPath={`url(#clip-avatar-${node.id})`}
                            />
                          ) : (
                            <text
                              x={node.x}
                              y={node.y}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className={`font-bold pointer-events-none ${
                                node.kind === 'provisional'
                                  ? 'fill-amber-900 dark:fill-amber-200 text-[10px]'
                                  : node.kind === 'owner'
                                    ? 'fill-white text-xs'
                                    : 'fill-white text-[11px]'
                              }`}
                            >
                              {node.shortLabel}
                            </text>
                          )}

                          {/* 仮人脈バッジまたは接続件数バッジ */}
                          {node.kind === 'provisional' ? (
                            <g transform={`translate(${node.x + node.radius - 3}, ${node.y - node.radius + 3})`}>
                              <circle r={8} className="fill-amber-500 stroke-white dark:stroke-neutral-900" strokeWidth={1.5} />
                              <text
                                textAnchor="middle"
                                dominantBaseline="central"
                                className="fill-white text-[8px] font-bold pointer-events-none"
                              >
                                仮
                              </text>
                            </g>
                          ) : node.kind === 'real' && node.degree > 0 ? (
                            <g transform={`translate(${node.x + node.radius - 3}, ${node.y - node.radius + 3})`}>
                              <circle
                                r={9}
                                className={
                                  relMode === 'ai_suggested'
                                    ? 'fill-indigo-600 stroke-white dark:stroke-neutral-900'
                                    : 'fill-emerald-600 stroke-white dark:stroke-neutral-900'
                                }
                                strokeWidth={1.5}
                              />
                              <text
                                textAnchor="middle"
                                dominantBaseline="central"
                                className="fill-white text-[9px] font-bold pointer-events-none"
                              >
                                {node.degree}
                              </text>
                            </g>
                          ) : null}

                          {/* ノード下部の氏名ラベル（白/黒ハローで視認性確保） */}
                          <text
                            x={node.x}
                            y={node.y + node.radius + 14}
                            textAnchor="middle"
                            className="text-[11px] font-bold fill-[#1D1D1F] dark:fill-[#F5F5F7] stroke-white dark:stroke-[#161618] pointer-events-none"
                            strokeWidth={3.5}
                            paintOrder="stroke"
                          >
                            {displayNameShort}
                          </text>
                          {node.kind === 'owner' && (
                            <text
                              x={node.x}
                              y={node.y + node.radius + 27}
                              textAnchor="middle"
                              className="text-[9px] font-semibold fill-apple-blue dark:fill-apple-darkBlue stroke-white dark:stroke-[#161618] pointer-events-none"
                              strokeWidth={3}
                              paintOrder="stroke"
                            >
                              自分（中心）
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                </g>
              </svg>

              {/* 空状態オーバーレイ */}
              {graphModel.visibleRealCount === 0 && (
                <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
                  <div className="max-w-xs p-5 rounded-2xl bg-white/95 dark:bg-[#1C1C1E]/95 border border-apple-border dark:border-apple-darkBorder text-center space-y-2 shadow-lg pointer-events-auto">
                    <Info className="w-6 h-6 text-neutral-400 mx-auto" />
                    <div className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      条件に一致する人脈がありません
                    </div>
                    <p className="text-[11px] text-neutral-500">
                      検索語句やカテゴリー・方向フィルターをリセットしてください。
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setCategoryFilter('ALL');
                        setDirectionFilter('all');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-apple-blue text-white text-xs font-semibold"
                    >
                      フィルターをリセット
                    </button>
                  </div>
                </div>
              )}

              {/* フローティング操作ツールバー（右下：ズーム・全体表示・自分中心・全画面） */}
              <div className="absolute bottom-3 right-3 flex items-center gap-1 p-1.5 rounded-2xl bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md border border-apple-border dark:border-apple-darkBorder shadow-lg z-10">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom(z => Number(Math.min(3.0, z * 1.25).toFixed(2)));
                  }}
                  className="w-9 h-9 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center justify-center transition-colors"
                  title="ズームイン"
                  aria-label="ズームイン"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <span
                  data-testid="graph-zoom-level"
                  className="text-[10px] font-mono font-semibold text-neutral-500 px-1 min-w-[38px] text-center"
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZoom(z => Number(Math.max(0.25, z * 0.8).toFixed(2)));
                  }}
                  className="w-9 h-9 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center justify-center transition-colors"
                  title="ズームアウト"
                  aria-label="ズームアウト"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <div className="w-px h-5 bg-apple-border dark:bg-apple-darkBorder mx-0.5" />
                <button
                  type="button"
                  onClick={handleFitToView}
                  className="h-9 px-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#1D1D1F] dark:text-[#F5F5F7] text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  title="全体表示へ戻る"
                >
                  <Scan className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全体表示</span>
                </button>
                <button
                  type="button"
                  onClick={handleCenterOnOwner}
                  className="h-9 px-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#1D1D1F] dark:text-[#F5F5F7] text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  title="自分を中心に戻す"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">自分を中心</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(prev => !prev)}
                  className="w-9 h-9 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center justify-center transition-colors"
                  title={isFullscreen ? '全画面を終了' : '全画面表示'}
                  aria-label={isFullscreen ? '全画面を終了' : '全画面表示'}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>

              {/* 操作ヒント（左下・十分な横幅があるデスクトップのみ表示してツールバー被りを完全防止） */}
              {!hasSelection && (
                <div className="hidden xl:flex absolute bottom-3 left-3 px-3 py-1.5 rounded-xl bg-white/90 dark:bg-[#1C1C1E]/90 border border-apple-border/80 dark:border-apple-darkBorder text-[11px] text-neutral-500 items-center gap-1.5 pointer-events-none">
                  <span>ドラッグで移動・人物や線をクリックで詳細表示</span>
                </div>
              )}
            </div>
          </div>

          {/* 選択時のみ表示される詳細サイドパネル（PCは右カラム、スマホ/タブレットは直下表示） */}
          {hasSelection && (
            <div className="w-full lg:w-[340px] shrink-0 overflow-y-auto">
              {renderDetailPanel()}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* モードB：紹介ツリー表示（互換モード・ライト/ダーク連動・横はみ出し完全解消） */}
      {/* ===================================================================== */}
      {viewMode === 'tree' && (
        <div className="rounded-3xl bg-white dark:bg-[#1C1C1E] border border-apple-border dark:border-apple-darkBorder p-4 sm:p-6 shadow-xs space-y-5 overflow-hidden">
          {/* ヘッダー＆凡例（ライト・ダーク自動連動） */}
          <div className="space-y-3 border-b border-apple-border dark:border-apple-darkBorder pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${relMode === 'actual' ? 'bg-emerald-500' : 'bg-indigo-500'}`} />
                <span className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {relMode === 'actual' ? '紹介・協業ツリー（確認済み実関係）' : 'AI事業シナジー・ツリー（未確定候補）'}
                </span>
              </div>
              <span className="text-[11px] text-neutral-500 font-mono">
                結線あり: {connectedTreeHubs.length}名 / 関係: {graphModel.totalFilteredRelationshipsCount}件
              </span>
            </div>

            {!isSimpleMode && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                {relMode === 'actual' ? (
                  <>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${badgeToneClass('referrer_origin')}`}>
                      <ArrowLeft className="w-3 h-3" />
                      <span>紹介元</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${badgeToneClass('receive_intro')}`}>
                      <ArrowLeft className="w-3 h-3" />
                      <span>相手から紹介</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${badgeToneClass('give_intro')}`}>
                      <ArrowRight className="w-3 h-3" />
                      <span>こちらが紹介</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${badgeToneClass('collaboration')}`}>
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>協業・同チャプター</span>
                    </span>
                  </>
                ) : (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold ${badgeToneClass('ai_synergy')}`}>
                    <Sparkles className="w-3 h-3" />
                    <span>AI推薦シナジー（確認後に紹介ハブで活用）</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 起点オーナーバッジ */}
          <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl bg-apple-blue/8 dark:bg-apple-darkBlue/15 border border-apple-blue/25 dark:border-apple-darkBlue/35 max-w-full">
            <div className="w-8 h-8 rounded-xl bg-apple-blue text-white flex items-center justify-center font-bold text-xs shrink-0">
              起点
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] flex flex-wrap items-center gap-1.5">
                <span>{owner.owner_name}</span>
                {(owner.company_name || owner.bni_chapter_name) && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white dark:bg-neutral-800 text-apple-blue dark:text-apple-darkBlue border border-apple-blue/20 truncate max-w-full">
                    {[owner.company_name, owner.bni_chapter_name].filter(Boolean).join(' / ')}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-neutral-500">
                紹介ツリーの中心（各関係行をタップすると根拠詳細を展開できます）
              </div>
            </div>
          </div>

          {/* ツリー本体（横はみ出しゼロのレスポンシブ設計） */}
          {visibleTreeHubs.length === 0 ? (
            <div className="p-6 rounded-2xl bg-neutral-50 dark:bg-neutral-900/60 border border-dashed border-apple-border dark:border-apple-darkBorder text-center space-y-2">
              <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                該当する関係エッジがありません
              </div>
              <p className="text-[11px] text-neutral-500">
                フィルターを変更するか、右上の「関係を追加」から紹介元・協業先を記録してください。
              </p>
            </div>
          ) : (
            <div className="relative pl-3 sm:pl-5 border-l-2 border-apple-blue/30 dark:border-apple-darkBlue/40 space-y-3.5">
              {visibleTreeHubs.map(({ person, bniChapter, companyName, items }) => {
                const subtitle = [bniChapter, companyName].filter(Boolean).join(' / ') || person.category_tags[0] || '実人脈';

                return (
                  <div
                    key={`tree-${person.id}`}
                    className="rounded-2xl bg-neutral-50/80 dark:bg-neutral-900/60 border border-apple-border dark:border-apple-darkBorder p-3.5 space-y-3 overflow-hidden"
                  >
                    {/* 第1階層：起点メンバーヘッダー（コンパクト表示） */}
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectPerson(person.id)}
                        className="group flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <UserAvatar name={person.display_name} avatarUrl={person.avatar_url} size="md" className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-apple-blue transition-colors truncate">
                            {person.display_name}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                            {subtitle}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openAddRelForPerson(person.id)}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-apple-blue transition-colors"
                        >
                          ＋結線
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPerson(person.id)}
                          className="min-h-[34px] px-2.5 py-1 rounded-xl bg-apple-blue/10 hover:bg-apple-blue text-apple-blue hover:text-white text-[11px] font-semibold flex items-center gap-0.5 transition-colors"
                        >
                          <span>カルテ</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* 第2階層：接続先リスト（スマホ・タブレットでも折り返し崩れ・横はみ出しゼロ） */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-2.5 border-l-2 border-emerald-500/30 dark:border-emerald-500/40">
                      {items.map(({ rel, partner, edgeCategory, shortBadge, provisionalBadge, partnerSubtitle }) => {
                        const isExpanded = Boolean(expandedEvidenceIds[rel.id]);
                        return (
                          <div
                            key={`branch-${person.id}-${rel.id}`}
                            className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-apple-border/80 dark:border-apple-darkBorder p-3 space-y-2 min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeToneClass(edgeCategory)}`}>
                                {renderEdgeIcon(edgeCategory, 'w-2.5 h-2.5')}
                                <span>{shortBadge}</span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEvidenceIds(prev => ({ ...prev, [rel.id]: !prev[rel.id] }))
                                  }
                                  className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                                >
                                  {isExpanded ? '閉じる' : '詳細'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRelationship(rel.id)}
                                  className="p-1 text-neutral-400 hover:text-red-500 rounded"
                                  title="この関係線を削除"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onSelectPerson(partner.id)}
                              className="w-full group flex items-center justify-between gap-2 text-left min-w-0"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <UserAvatar name={partner.display_name} avatarUrl={partner.avatar_url} size="sm" className="shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-apple-blue flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{partner.display_name}</span>
                                    {partner.status === 'provisional' && (
                                      <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 shrink-0">
                                        {provisionalBadge}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                                    {partnerSubtitle}
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-apple-blue shrink-0" />
                            </button>

                            <div className={`text-[11px] text-neutral-600 dark:text-neutral-300 ${isExpanded ? '' : 'line-clamp-1'}`}>
                              {rel.relationship_type}
                            </div>

                            {isExpanded && rel.evidence_text && (
                              <div className="text-[11px] text-neutral-600 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-900/70 p-2.5 rounded-lg border border-apple-border/60 dark:border-apple-darkBorder leading-relaxed break-words">
                                <span className="font-semibold text-neutral-500 dark:text-neutral-300">根拠: </span>
                                {rel.evidence_text}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {connectedTreeHubs.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowAllTreeBranches(prev => !prev)}
                  className="w-full min-h-[42px] py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center justify-center gap-1.5"
                >
                  {showAllTreeBranches ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      <span>表示を上位12名に折りたたむ</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      <span>残り {connectedTreeHubs.length - 12} 名のツリーをすべて展開する</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* 単独登録メンバー（このモードでエッジ未登録の実人脈） */}
          {standaloneTreeHubs.length > 0 && (
            <div className="pt-4 border-t border-apple-border dark:border-apple-darkBorder space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-neutral-500">
                <span className="font-semibold flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-apple-blue" />
                  <span>単独登録メンバー（結線未登録: {standaloneTreeHubs.length}名）</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {standaloneTreeHubs.slice(0, 20).map(({ person, companyName, bniChapter }) => (
                  <div
                    key={`standalone-${person.id}`}
                    className="flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-apple-border dark:border-apple-darkBorder max-w-full"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPerson(person.id)}
                      className="flex items-center gap-2 min-w-0 text-left"
                    >
                      <UserAvatar name={person.display_name} avatarUrl={person.avatar_url} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-apple-blue truncate max-w-[130px]">
                          {person.display_name}
                        </div>
                        {(bniChapter || companyName) && (
                          <div className="text-[9px] text-neutral-500 truncate max-w-[130px]">
                            {bniChapter || companyName}
                          </div>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddRelForPerson(person.id)}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder hover:border-apple-blue text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 transition-colors shrink-0"
                    >
                      ＋結線
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 手動関係性追加モーダル（既存ロジック完全維持） */}
      {isAddRelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <form
            onSubmit={handleCreateRelationship}
            className="w-full max-w-md bg-white dark:bg-[#1C1C1E] rounded-3xl border border-apple-border dark:border-apple-darkBorder p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-apple-border dark:border-apple-darkBorder">
              <h3 className="font-bold text-sm text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center space-x-2">
                <LinkIcon className="w-4 h-4 text-apple-blue" />
                <span>人脈同士の関係を記録</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddRelModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-500 font-semibold mb-1">人物A（起点・紹介元など） *</label>
                <select
                  value={fromPersonId}
                  onChange={(e) => setFromPersonId(e.target.value)}
                  className="w-full min-h-[42px] p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7]"
                >
                  {allPersons.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.display_name} {p.status === 'provisional' ? '(仮人脈)' : '(実人脈)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-500 font-semibold mb-1">人物B（相手・紹介先など） *</label>
                <select
                  value={toPersonId}
                  onChange={(e) => setToPersonId(e.target.value)}
                  className="w-full min-h-[42px] p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7]"
                >
                  {allPersons
                    .filter(p => p.id !== fromPersonId)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.display_name} {p.status === 'provisional' ? '(仮人脈)' : '(実人脈)'}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-neutral-500 font-semibold mb-1">関係性の種類 *</label>
                <select
                  value={relType}
                  onChange={(e) => setRelType(e.target.value)}
                  className="w-full min-h-[42px] p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7]"
                >
                  <option value="相手から紹介してもらう（先方 → 自分へ紹介予定）">⬅ 相手から紹介してもらう（先方 → 自分へ紹介予定）</option>
                  <option value="こちらが紹介・繋ぐ（自分 → 先方へ紹介予定）">➡ こちらが紹介・繋ぐ（自分 → 先方へ紹介予定）</option>
                  <option value="紹介元（この方を自分に紹介してくれた人）">⬅ 紹介元（この方を自分に紹介してくれた人）</option>
                  <option value="共同プロジェクト・協業">⇄ 共同プロジェクト・協業</option>
                  <option value="同チャプター・同所属">⇄ 同チャプター・同所属</option>
                  <option value="同席面談・取引実績">⇄ 同席面談・取引実績</option>
                </select>
              </div>

              <div>
                <label className="block text-neutral-500 font-semibold mb-1">根拠・メモ</label>
                <input
                  type="text"
                  placeholder="例: だんじりチャプターの三島様よりご紹介、同じ案件で連携中など"
                  value={evidenceText}
                  onChange={(e) => setEvidenceText(e.target.value)}
                  className="w-full min-h-[42px] p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-apple-border dark:border-apple-darkBorder text-[#1D1D1F] dark:text-[#F5F5F7]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-apple-border dark:border-apple-darkBorder flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsAddRelModalOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-apple-blue dark:bg-apple-darkBlue text-white text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                関係性を記録して結線
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
