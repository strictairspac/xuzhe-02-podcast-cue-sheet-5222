import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import { canFastForward, mergeDraft, parseRevision, pendingIds, sameDraft } from './revisions'
import type { Item, Parameters, Role, State } from './types'

function seed(): State {
  const items = structuredClone(seedRecords)
  return { items, runs: [], handoffs: [], role: 'operator', baseItems: structuredClone(items), revisions: [], imports: [] }
}

export function createWorkspace() {
  let current: State = readState() ?? seed()
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      if (source.id && pendingIds(current.revisions).has(source.id)) return '这条标记处于待定状态，请先在剪辑台定稿。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      if (pendingIds(current.revisions).has(id)) return '这条标记处于待定状态，请先在剪辑台定稿。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    integrate(text: string): { ok: boolean; message: string } {
      if (current.role !== 'operator') return { ok: false, message: '请切换到录入员后合并改稿。' }
      const { file, error } = parseRevision(text)
      if (!file) return { ok: false, message: error ?? '改稿文件无法读取。' }
      if (current.imports.includes(file.batch)) {
        return { ok: true, message: '这份改稿已经导入过，未重复合并，底稿与已定选择保持不变。' }
      }
      const imports = [...current.imports, file.batch]
      const pending = pendingIds(current.revisions)
      if (!pending.size && canFastForward(file.base, current.items, file.items)) {
        const items = structuredClone(file.items)
        const changed = !sameDraft(items, current.items)
        const failure = commit({ ...current, items, baseItems: structuredClone(file.items), imports })
        if (failure) return { ok: false, message: failure }
        return { ok: true, message: changed ? `已接收改稿，底稿更新为 ${items.length} 条标记。` : '改稿内容与当前底稿一致，没有新的改动。' }
      }
      const result = mergeDraft(file.base, current.items, file.items, file.batch, pending)
      const parts: string[] = []
      if (result.added) parts.push(`新增 ${result.added} 处`)
      if (result.updated) parts.push(`更新 ${result.updated} 处`)
      if (result.removed) parts.push(`删除 ${result.removed} 处`)
      if (result.revisions.length) parts.push(`待定 ${result.revisions.length} 处`)
      if (result.skipped) parts.push(`${result.skipped} 处已在待定中，本次未触碰`)
      const failure = commit({ ...current, items: result.items, revisions: [...current.revisions, ...result.revisions], imports })
      if (failure) return { ok: false, message: failure }
      return { ok: true, message: parts.length ? '已合并改稿：' + parts.join('、') + '。' : '改稿内容与当前底稿一致，没有新的改动。' }
    },
    resolve(id: string, choice: 'local' | 'incoming') {
      if (current.role !== 'operator') return '请切换到录入员后定稿。'
      const revision = current.revisions.find(row => row.id === id)
      if (!revision) return '这条待定标记已处理。'
      const chosen = choice === 'local' ? revision.local : revision.incoming
      const at = current.items.findIndex(item => item.id === revision.itemId)
      const items = current.items.filter(item => item.id !== revision.itemId)
      if (chosen) items.splice(at >= 0 ? at : items.length, 0, structuredClone(chosen))
      return commit({ ...current, items, revisions: current.revisions.filter(row => row.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const pending = pendingIds(current.revisions)
      const items = current.items.filter(item => selected.includes(item.id) && !pending.has(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
