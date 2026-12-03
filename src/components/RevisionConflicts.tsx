import { useState } from 'react'
import { fields } from '../domain/records'
import type { Item, Revision } from '../core/types'
import { rowTime } from '../core/workspace'
import { workspace } from '../store'
import { Button, StatusPill } from '../library'

function differs(item: Item, other: Item | null, key: string): boolean {
  if (!other) return false
  if (key === 'name') return item.name !== other.name
  if (key === 'group') return item.group !== other.group
  if (key === 'note') return item.note !== other.note
  return item.values[key] !== other.values[key]
}

function VersionCard({ title, item, other }: { title: string; item: Item | null; other: Item | null }) {
  return <div className="version-card">
    <h3>{title}</h3>
    {item ? <dl>
      <div className={differs(item, other, 'name') ? 'diff' : ''}><dt>名称</dt><dd>{item.name}</dd></div>
      <div className={differs(item, other, 'group') ? 'diff' : ''}><dt>分组</dt><dd>{item.group}</dd></div>
      {fields.map(field => <div key={field.key} className={differs(item, other, field.key) ? 'diff' : ''}>
        <dt>{field.label}</dt><dd>{item.values[field.key]}{field.unit ? ' ' + field.unit : ''}</dd>
      </div>)}
      <div className={differs(item, other, 'note') ? 'diff' : ''}><dt>备注</dt><dd>{item.note || '—'}</dd></div>
    </dl> : <p className="dropped">这一侧删除了该标记。</p>}
  </div>
}

export default function RevisionConflicts({ revisions, editable }: { revisions: Revision[]; editable: boolean }) {
  const [error, setError] = useState('')
  function choose(id: string, choice: 'local' | 'incoming') {
    setError(workspace.resolve(id, choice))
  }
  if (!revisions.length) {
    return <section className="panel"><h2>待定标记</h2>
      <p>暂无待定标记。改稿与本机底稿不冲突时会直接合并；两侧改得不一致时，双方版本会列在这里供选择。</p>
    </section>
  }
  return <section className="panel">
    <div className="actions"><h2>待定标记</h2><StatusPill tone="warn">{revisions.length} 处待定</StatusPill></div>
    <p>同一标记两侧改得不一致，双方版本都已保留。定稿前这些标记不参加章节编排，选定版本后按所选内容参加。</p>
    {revisions.map(revision => <article className="conflict-card" key={revision.id}>
      <header className="conflict-head">
        <strong>{(revision.local ?? revision.incoming ?? revision.base)?.name ?? revision.itemId}</strong>
        <small>{rowTime(revision.at)} 导入</small>
      </header>
      <div className="conflict-versions">
        <VersionCard title="本机版本" item={revision.local} other={revision.incoming} />
        <VersionCard title="改稿版本" item={revision.incoming} other={revision.local} />
      </div>
      <div className="actions action-row">
        <Button primary disabled={!editable} onClick={() => choose(revision.id, 'local')}>
          {revision.local ? '保留本机版本' : '确认本机删除'}</Button>
        <Button disabled={!editable} onClick={() => choose(revision.id, 'incoming')}>
          {revision.incoming ? '采用改稿版本' : '确认改稿删除'}</Button>
      </div>
    </article>)}
    {!editable && <p><small>请切换到录入员后定稿。</small></p>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </section>
}
