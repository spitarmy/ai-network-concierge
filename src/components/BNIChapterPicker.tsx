import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Award, X, Check, MapPin } from 'lucide-react';
import { searchOfficialBNIChapters } from '../services/bniChapterResolver';

export interface SelectedChapterValue {
  chapterId: string;
  chapterName: string;
  regionName: string;
}

interface BNIChapterPickerProps {
  selectedChapterId: string;
  selectedChapterName: string;
  selectedRegionName?: string;
  onSelect: (value: SelectedChapterValue | null) => void;
  placeholder?: string;
  allowClear?: boolean;
  needsReview?: boolean;
}

export const BNIChapterPicker: React.FC<BNIChapterPickerProps> = ({
  selectedChapterId,
  selectedChapterName,
  selectedRegionName,
  onSelect,
  placeholder = '全国401公式チャプターを検索（例：インパクト、志、名古屋、Tifonet...）',
  allowClear = true,
  needsReview = false,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchOfficialBNIChapters(query, 24), [query]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const hasSelection = Boolean(selectedChapterName && selectedChapterName.trim());

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      {hasSelection && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
            needsReview
              ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
              : 'bg-apple-blue/8 dark:bg-apple-darkBlue/15 border-apple-blue/30 dark:border-apple-darkBlue/40 text-[#1D1D1F] dark:text-[#F5F5F7]'
          }`}
        >
          <div className="flex items-center space-x-2 min-w-0">
            <Award className={`w-4 h-4 shrink-0 ${needsReview ? 'text-amber-600' : 'text-apple-blue dark:text-apple-darkBlue'}`} />
            <div className="min-w-0">
              <div className="font-bold truncate">{selectedChapterName}</div>
              {selectedRegionName && (
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate flex items-center space-x-1">
                  <MapPin className="w-2.5 h-2.5 shrink-0" />
                  <span>{selectedRegionName.replace(/\s*\(.*?\)/, '')}</span>
                </div>
              )}
            </div>
          </div>
          {allowClear && (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                setQuery('');
              }}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-neutral-500 hover:text-red-500 transition-colors shrink-0"
              title="チャプターを解除（BNI外・未設定）"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder={hasSelection ? '別の公式チャプターへ変更検索...' : placeholder}
          className={`w-full pl-8 pr-8 py-2.5 min-h-[44px] rounded-xl bg-neutral-50 dark:bg-neutral-900 border text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-neutral-400 focus:outline-none focus:ring-2 transition-all ${
            needsReview && !hasSelection
              ? 'border-amber-400 dark:border-amber-600 focus:ring-amber-500/40'
              : 'border-apple-border dark:border-apple-darkBorder focus:ring-apple-blue/40'
          }`}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="absolute z-40 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-2xl bg-white dark:bg-[#232326] border border-apple-border dark:border-apple-darkBorder shadow-xl divide-y divide-neutral-100 dark:divide-neutral-800">
          {allowClear && (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                setQuery('');
                setIsOpen(false);
              }}
              className="w-full px-3.5 py-2.5 min-h-[44px] text-left text-xs text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center justify-between transition-colors"
            >
              <span>未所属 / BNI外（チャプターなし）</span>
              {!hasSelection && <Check className="w-3.5 h-3.5 text-apple-blue" />}
            </button>
          )}

          {results.map(item => {
            const isSelected =
              item.chapter.id === selectedChapterId ||
              item.chapter.chapter_name === selectedChapterName;
            return (
              <button
                key={item.chapter.id}
                type="button"
                onClick={() => {
                  onSelect({
                    chapterId: item.chapter.id,
                    chapterName: item.chapter.chapter_name,
                    regionName: item.region?.region_name || '',
                  });
                  setQuery('');
                  setIsOpen(false);
                }}
                className={`w-full px-3.5 py-2.5 min-h-[44px] text-left text-xs hover:bg-apple-blue/8 dark:hover:bg-apple-darkBlue/15 flex items-center justify-between gap-2 transition-colors ${
                  isSelected ? 'bg-apple-blue/10 dark:bg-apple-darkBlue/20' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {item.chapter.chapter_name}
                  </div>
                  <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                    {item.regionShortName}
                    {item.chapter.meeting_day ? ` • ${item.chapter.meeting_day}` : ''}
                  </div>
                </div>
                {isSelected && <Check className="w-4 h-4 text-apple-blue shrink-0" />}
              </button>
            );
          })}

          {results.length === 0 && query.trim().length >= 2 && (
            <div className="p-3 space-y-2 text-xs">
              <p className="text-neutral-500 text-[11px]">
                公式401リストに一致するチャプターが見つかりませんでした。
              </p>
              <button
                type="button"
                onClick={() => {
                  const clean = query.trim().replace(/チャプター$/, '');
                  onSelect({
                    chapterId: '',
                    chapterName: `${clean}チャプター`,
                    regionName: '',
                  });
                  setQuery('');
                  setIsOpen(false);
                }}
                className="w-full py-2 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] text-left"
              >
                「{query.trim().replace(/チャプター$/, '')}チャプター」として手動設定
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
