import { fields } from '../domain/records'
import { validateFields } from './validation'
import type { Item, Revision, State } from './types'

export const REVISION_KIND = 'cue-sheet-revision'

export type RevisionFile = {
  kind: typeof REVISION_KIND
  version: 1
  batch: string
  at: string
  base: Item[]
  items: Item[]
}

export function sameItem(a: Revision['local'], b: Revision['local']): boolean {
  if (!a || !b) return a === b
  if (a.id !== b.id || a.name !== b.name || a.group !== b.group || a.note !== b.note) return false
  const keys = Object.keys(a.values)
  return keys.length === Object.keys(b.values).length && keys.every(key => a.values[key] === b.values[key])
}

export function sameDraft(a: Item[], b: Item[]): boolean {
  if (a.length !== b.length) return false
  const other = new Map(b.map(item => [item.id, item]))
  return a.every(item => sameItem(item, other.get(item.id) ?? null))
}

function validItem(raw: unknown): raw is Item {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const item = raw as Item
  if (typeof item.id !== 'string' || !item.id.trim()) return false
  if (typeof item.name !== 'string' || typeof item.group !== 'string' || typeof item.note !== 'string') return false
  if (!item.values || typeof item.values !== 'object' || Array.isArray(item.values)) return false
  return !validateFields(fields, item.values)
}

export function parseRevision(text: string): { file?: RevisionFile; error?: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: '文件不是有效的 JSON，请使用剪辑台导出的改稿。' }
  }
  const draft = data as Partial<RevisionFile>
  if (!draft || typeof draft !== 'object' || draft.kind !== REVISION_KIND) return { error: '这不是剪辑台导出的改稿文件。' }
  if (draft.version !== 1) return { error: '改稿文件版本不受支持。' }
  if (typeof draft.batch !== 'string' || !draft.batch) return { error: '改稿文件缺少批次标识。' }
  if (!Array.isArray(draft.base) || !Array.isArray(draft.items) || !draft.base.every(validItem) || !draft.items.every(validItem)) {
    return { error: '改稿中的标记内容不完整或已损坏。' }
  }
  return { file: { kind: REVISION_KIND, version: 1, batch: draft.batch, at: typeof draft.at === 'string' ? draft.at : '', base: draft.base, items: draft.items } }
}

export function buildRevision(state: State): RevisionFile {
  return {
    kind: REVISION_KIND,
    version: 1,
    batch: crypto.randomUUID(),
    at: new Date().toISOString(),
    base: structuredClone(state.baseItems),
    items: structuredClone(state.items),
  }
}

export function pendingIds(revisions: Revision[]): Set<string> {
  return new Set(revisions.map(revision => revision.itemId))
}

// 本机相对共同底稿的每一处改动，改稿里都已包含时，可以直接跟进到改稿版本。
export function canFastForward(base: Item[], local: Item[], incoming: Item[]): boolean {
  const baseMap = new Map(base.map(item => [item.id, item]))
  const localMap = new Map(local.map(item => [item.id, item]))
  const incomingMap = new Map(incoming.map(item => [item.id, item]))
  const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...incomingMap.keys()])
  for (const id of ids) {
    const own = localMap.get(id) ?? null
    if (sameItem(own, baseMap.get(id) ?? null) || sameItem(own, incomingMap.get(id) ?? null)) continue
    return false
  }
  return true
}

export type MergeResult = {
  items: Item[]
  revisions: Revision[]
  added: number
  updated: number
  removed: number
  skipped: number
}

// 以共同底稿为基准的三方合并：仅一侧改动直接并入；两侧不一致或一删一改时双方版本都保留为待定。
export function mergeDraft(base: Item[], local: Item[], incoming: Item[], batch: string, skip: Set<string>): MergeResult {
  const baseMap = new Map(base.map(item => [item.id, item]))
  const localMap = new Map(local.map(item => [item.id, item]))
  const incomingMap = new Map(incoming.map(item => [item.id, item]))
  const ordered = [...local.map(item => item.id), ...incoming.filter(item => !localMap.has(item.id)).map(item => item.id)]
  const items: Item[] = []
  const revisions: Revision[] = []
  let added = 0, updated = 0, removed = 0, skipped = 0
  for (const id of ordered) {
    const b = baseMap.get(id) ?? null
    const l = localMap.get(id) ?? null
    const r = incomingMap.get(id) ?? null
    if (skip.has(id)) {
      if (l) items.push(l)
      skipped += 1
      continue
    }
    if (sameItem(l, r)) {
      if (l) items.push(l)
      continue
    }
    if (sameItem(b, l)) {
      if (r) {
        items.push(r)
        if (b) updated += 1
        else added += 1
      } else removed += 1
      continue
    }
    if (sameItem(b, r)) {
      if (l) items.push(l)
      continue
    }
    if (l) items.push(l)
    revisions.push({ id: crypto.randomUUID(), itemId: id, base: b, local: l, incoming: r, batch, at: new Date().toISOString() })
  }
  return { items, revisions, added, updated, removed, skipped }
}
