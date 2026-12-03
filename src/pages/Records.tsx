import { useState } from 'react'
import { Link } from 'react-router-dom'
import { meta } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { pendingIds } from '../core/revisions'
import { emptyRecord } from '../core/validation'
import type { Item } from '../core/types'
import { fields } from '../domain/records'
import { Button } from '../library'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead'
import RecordTable from '../components/RecordTable'
import RecordEditor from '../components/RecordEditor'

export default function Records() {
  const { items, role, revisions } = useWorkspace()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [edited, setEdited] = useState<Item>()
  const editable = role === 'operator'
  const pending = pendingIds(revisions)
  const visible = matchingRecords(items, query, group)

  return <main>
    <SectionHead title={meta.modules[1]} hint="筛选本批资料。演算可直接引用这里的记录。">
      {editable && <Button primary onClick={() => setEdited(emptyRecord(fields))}>新增记录</Button>}
    </SectionHead>
    <section className="panel">
      {pending.size > 0 && <p className="feedback">{pending.size} 处标记待定，定稿前不参加章节编排。<Link className="app-link" to="/">前往{meta.modules[0]}处理</Link></p>}
      <div className="filters">
        <label className="field"><span>搜索记录</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="名称、分组、备注或字段值" /></label>
        <label className="field"><span>分组</span><select value={group} onChange={event => setGroup(event.target.value)}><option value="">全部分组</option>
          {groupNames(items).map(name => <option key={name}>{name}</option>)}</select></label>
        <small>{visible.length} / {items.length} 条</small>
      </div>
      <RecordTable items={visible} fields={fields} editable={editable} pending={pending} onEdit={setEdited} />
    </section>
    {edited && editable && <RecordEditor source={edited} onSave={workspace.save} onRemove={workspace.remove} onClose={() => setEdited(undefined)} />}
  </main>
}
