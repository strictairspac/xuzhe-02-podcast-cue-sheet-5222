import { useRef, useState } from 'react'
import { exportRevision } from '../core/exports'
import { useWorkspace, workspace } from '../store'
import { Button } from '../library'

type Outcome = { ok: boolean; message: string }

export default function RevisionExchange() {
  const state = useWorkspace()
  const [outcome, setOutcome] = useState<Outcome>()
  const picker = useRef<HTMLInputElement>(null)
  const editable = state.role === 'operator'

  function integrate(file: File | undefined) {
    if (!file) return
    file.text()
      .then(text => setOutcome(workspace.integrate(text)))
      .catch(() => setOutcome({ ok: false, message: '文件读取失败，请重试。' }))
  }

  return <section className="panel">
    <h2>改稿交换</h2>
    <p>把当前底稿导出为改稿文件，另一台电脑离线修改后带回本页导入合并。同一份改稿重复导入不会重复生效。</p>
    <div className="actions">
      <Button primary onClick={() => exportRevision(state)} disabled={state.role === 'reader'}>导出改稿</Button>
      <Button onClick={() => picker.current?.click()} disabled={!editable}>导入改稿</Button>
      <input ref={picker} type="file" accept="application/json,.json" hidden
        onChange={event => { integrate(event.target.files?.[0]); event.target.value = '' }} />
    </div>
    {!editable && <p><small>请切换到录入员后导入改稿。</small></p>}
    {outcome && <p className={outcome.ok ? '' : 'feedback'} role={outcome.ok ? undefined : 'alert'}>{outcome.message}</p>}
    <small>已合并 {state.imports.length} 份改稿 · 当前底稿 {state.items.length} 条标记</small>
  </section>
}
