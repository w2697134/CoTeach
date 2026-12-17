import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileText, Plus } from 'lucide-react';
import { useCrumbs } from '../../components/layout/Crumbs';
import { fmtTime } from '../../lib/format';
import { toast } from '../../lib/store';
import { Card, ErrorState, Segmented, Skeleton, cn } from '../../components/ui';
import { TA, changesQuery, treeQuery, useKnowledgeBases, usePrefetchKb, type Change, type KnowledgeBase, type TreeFile } from './data';
import { KeeperPanel, type KeeperHandle } from './KeeperPanel';
import { KnowledgeTools } from './Manage';
import { NewKnowledgeBaseModal } from './NewKnowledgeBase';
import { pickedFromDrop, type Picked } from './intake';
import { ActivityList, type KbActivity } from './Activity';
import { DropCover, DropTray, useHandIn, usePageDrop } from './DropTray';
import { activitiesOf, isOriginal, nameOf, originsOf, pathName, suggestionsFor, touchedAt } from './insight';

const byName = (a: TreeFile, b: TreeFile) => nameOf(a).localeCompare(nameOf(b), 'zh', { numeric: true });

/**
 * 一个知识库一张卡片：书本图标、名字、几篇笔记几份原件；中间列最近动过的三篇笔记的名字，点名字直接打开那篇；
 * 底下写哪天整理过。点卡片别的地方进这个库，右上角「⋯」改名、删除。
 */
function KbCard({
  kb,
  files,
  loading,
  touched,
  lastAt,
  live,
  onOpen,
  onOpenFile,
  onHover,
}: {
  kb: KnowledgeBase;
  files: TreeFile[];
  loading: boolean;
  touched: Map<string, { at: number; added: boolean }>;
  lastAt: number | null;
  /** 助教这会儿在这个库里写、改的笔记 */
  live: string[];
  onOpen: () => void;
  onOpenFile: (path: string) => void;
  onHover: () => void;
}) {
  const notes = files.filter((f) => !isOriginal(f));
  const originals = files.filter(isOriginal);
  const known = new Set(files.map((f) => f.path));
  const writing = live.filter((p) => !known.has(p) && /\.md$/i.test(p)).slice(0, 3);
  const working = new Set(live.filter((p) => known.has(p)));
  // 正在改的排最前，再是最近动过的
  const rank = (f: TreeFile) => (working.has(f.path) ? Infinity : (touched.get(f.path)?.at ?? 0));
  const recent = [...notes].sort((a, b) => rank(b) - rank(a) || byName(a, b)).slice(0, Math.max(0, 3 - writing.length));
  const counts = [notes.length && `${notes.length} 篇笔记`, originals.length && `${originals.length} 份原件`, kb.term, kb.status === 'archived' && '已封存']
    .filter(Boolean)
    .join(' · ');
  return (
    <article className="group relative flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-xs transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-md sm:p-5">
      <button
        type="button"
        onClick={onOpen}
        onPointerEnter={onHover}
        onFocus={onHover}
        aria-label={`打开${kb.name}`}
        className="absolute inset-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      />
      <div className="pointer-events-none flex items-start gap-3">
        <img
          src="/illustrations/kb/books.webp"
          alt=""
          draggable={false}
          className="size-12 shrink-0 select-none object-contain transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-105"
        />
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="line-clamp-2 break-words text-[17px] font-semibold leading-6 text-ink transition-colors group-hover:text-brand-ink">{kb.name}</h3>
          {counts && <p className="mt-0.5 truncate text-[14px] text-ink-3">{counts}</p>}
        </div>
        <div className="pointer-events-auto relative z-10 -mr-1.5 -mt-1">
          <KnowledgeTools kb={kb} />
        </div>
      </div>
      {kb.pending > 0 && (
        <span className="pointer-events-none mt-3 self-start rounded-full bg-brand px-2 text-[13px] font-medium leading-[22px] text-white">{kb.pending} 处等你确认</span>
      )}
      <div className="pointer-events-none mt-4 flex-1">
        {loading ? (
          <div className="space-y-2.5 px-1 pt-1">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : recent.length + writing.length ? (
          <ul className="-mx-2 space-y-0.5">
            {writing.map((p) => (
              <li key={`writing:${p}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[15px] text-brand-ink">
                <span className="mx-[5px] size-1.5 shrink-0 animate-pulse rounded-full bg-brand" />
                <span className="min-w-0 truncate">{pathName(p)}</span>
                <span className="ml-auto shrink-0 pl-2 text-[13px]">在写</span>
              </li>
            ))}
            {recent.map((f) => (
              <li key={f.path}>
                <button
                  type="button"
                  onClick={() => onOpenFile(f.path)}
                  className="pointer-events-auto relative z-10 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[15px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <FileText className="size-4 shrink-0 text-ink-3" />
                  <span className="min-w-0 truncate">{pathName(f.path)}</span>
                  {working.has(f.path) && <span className="ml-auto shrink-0 pl-2 text-[13px] text-brand-ink">在改</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-2 px-3 py-5 text-center text-[14px] text-ink-3">
            {originals.length ? `${originals.length} 份原件，还没整理成笔记` : '还没有资料'}
          </p>
        )}
      </div>
      <div className="pointer-events-none mt-4 flex items-center gap-2 text-[13px] text-ink-3">
        <span className="min-w-0 truncate">{lastAt ? `${fmtTime(lastAt, false)}整理过` : ''}</span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-brand-ink">
          {files.length ? `全部 ${files.length} 份` : '打开'}
          <ChevronRight className="size-4" />
        </span>
      </div>
    </article>
  );
}

/**
 * 知识库最外层：老师的资料空间。最上面是交资料的地方（交到哪个库由助教看内容定），接着「最近」助教整理了什么，
 * 下面每个知识库一张卡片，排成网格。右边是 CoT 助教，只有一个，管所有的知识库。
 */
export function KnowledgeHomePage() {
  useCrumbs([{ label: '知识库' }]);
  const navigate = useNavigate();
  const prefetch = usePrefetchKb();
  const bases = useKnowledgeBases();
  const list = useMemo(() => bases.data?.knowledgeBases || [], [bases.data]);
  // 每个库的文件和改动；顺便取好，点进去不用再等
  const trees = useQueries({ queries: list.map((k) => treeQuery(k.id)) });
  const logs = useQueries({ queries: list.map((k) => changesQuery(k.id)) });
  const keeper = useRef<KeeperHandle>(null);
  const [creating, setCreating] = useState(false);
  // 手机上一次只放一栏：先看资料
  const [pane, setPane] = useState<'page' | 'keeper'>('page');
  const status = useHandIn(null);

  // 文件和改动哪个库的变了才重算
  const version = [...trees, ...logs].map((r) => r.dataUpdatedAt).join(',');
  // 最外层没订各个库的推送：改动记录一变，摆着的笔记卡片重新取一次开头几行
  const qc = useQueryClient();
  const changed = logs.map((l) => l.dataUpdatedAt).join(',');
  const seenChanged = useRef(changed);
  useEffect(() => {
    if (seenChanged.current === changed) return;
    const first = seenChanged.current.split(',').some((t) => t === '0') || !seenChanged.current;
    seenChanged.current = changed;
    if (first) return;
    void qc.invalidateQueries({ queryKey: ['kb-file'] });
    void qc.invalidateQueries({ queryKey: ['kb-preview'] });
  }, [changed, qc]);
  const shelves = useMemo(
    () =>
      list.map((kb, i) => {
        const files = trees[i]?.data?.files || [];
        const changes: Change[] = logs[i]?.data?.changes || [];
        const origins = originsOf(files, changes);
        const activities: KbActivity[] = activitiesOf(changes, files).map((a) => ({ ...a, kbId: kb.id, kbName: list.length > 1 ? kb.name : undefined }));
        return { kb, files, loading: !trees[i]?.data, origins, touched: touchedAt(changes), activities, lastAt: activities[0]?.at ?? null };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, version],
  );
  const activities = useMemo(() => shelves.flatMap((s) => s.activities).sort((a, b) => b.at - a.at), [shelves]);
  // 先说最近整理过的那个库
  const suggestions = useMemo(
    () => [...new Set([...shelves].sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0)).flatMap((s) => suggestionsFor(s.files, s.origins)))].slice(0, 3),
    [shelves],
  );

  const handIn = (picked: Picked[]) => {
    if (!picked.length) return;
    const sent = keeper.current?.handInNow?.(picked);
    if (sent) return;
    setPane('keeper');
    toast.info('助教这会儿在回话', '文件先放在输入框上了，它回完你点发送');
  };
  const openFile = (kbId: number, path: string) => navigate(`/knowledge/${kbId}?f=${encodeURIComponent(path)}`);
  const openChange = (kbId: number, id: number) => navigate(`/knowledge/${kbId}?change=${id}`);
  const drop = usePageDrop(handIn, list.length > 0);

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-3" {...drop.handlers}>
      {drop.dragging && <DropCover />}
      <div className="px-1 lg:hidden">
        <Segmented
          value={pane}
          onChange={setPane}
          options={[
            { value: 'page', label: '知识库' },
            { value: 'keeper', label: TA.name },
          ]}
        />
      </div>
      {/* 宽屏两栏：资料空间、CoT 助教；手机一次一栏 */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px] min-[90rem]:grid-cols-[minmax(0,1fr)_360px] min-[107.5rem]:grid-cols-[minmax(0,1fr)_384px]">
        <Card padded={false} className={cn('min-h-0 overflow-hidden rounded-2xl lg:block', pane !== 'page' && 'max-lg:hidden')}>
          <div className="h-full min-h-0 overflow-y-auto">
            <div className="mx-auto w-full max-w-[1120px] px-4 pb-12 pt-6 sm:px-6 sm:pt-8">
              {bases.error ? (
                <ErrorState error={bases.error} onRetry={() => bases.refetch()} />
              ) : !bases.data ? (
                <Skeleton className="h-[104px] rounded-2xl" />
              ) : !list.length ? (
                <div className="flex flex-col items-center px-6 py-16 text-center">
                  <img src="/illustrations/kb/books.webp" alt="" draggable={false} className="size-36 select-none object-contain" />
                  <p className="mt-4 text-[18px] font-semibold text-ink">还没有知识库</p>
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand px-4 text-[15px] font-medium text-white shadow-xs transition-colors hover:bg-brand-hover"
                  >
                    <Plus className="size-4" />
                    新建知识库
                  </button>
                </div>
              ) : (
                <>
                  <DropTray onPick={handIn} status={status} onOpenChange={openChange} />
                  <ActivityList
                    className="mt-7"
                    items={activities}
                    onOpenFile={openFile}
                    onOpenChange={openChange}
                    onOpenAll={list.length === 1 ? () => navigate(`/knowledge/${list[0].id}?v=changes`) : undefined}
                  />
                  {/* 一个知识库一张卡片，排成网格；最后一格新建 */}
                  <div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
                    {shelves.map((s) => (
                      <KbCard
                        key={s.kb.id}
                        kb={s.kb}
                        files={s.files}
                        loading={s.loading}
                        touched={s.touched}
                        lastAt={s.lastAt}
                        live={status.touching.filter((t) => t.kbId === s.kb.id || (t.kbId === null && list.length === 1)).map((t) => t.path)}
                        onOpen={() => navigate(`/knowledge/${s.kb.id}`)}
                        onOpenFile={(path) => openFile(s.kb.id, path)}
                        onHover={() => prefetch(s.kb.id)}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setCreating(true)}
                      className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-[15px] text-ink-2 transition-colors hover:border-brand/50 hover:bg-brand-soft/40 hover:text-brand-ink sm:min-h-[160px] sm:flex-col"
                    >
                      <Plus className="size-4 sm:size-5" />
                      新建知识库
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </Card>
        <Card padded={false} className={cn('min-h-0 overflow-hidden rounded-2xl lg:block', pane !== 'keeper' && 'max-lg:hidden')}>
          <KeeperPanel ref={keeper} kbId={null} suggestions={suggestions} onOpenChange={openChange} />
        </Card>
      </div>
      <NewKnowledgeBaseModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          navigate(`/knowledge/${id}`);
        }}
      />
    </div>
  );
}
