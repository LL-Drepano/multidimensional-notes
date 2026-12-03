import type { JSONContent } from '@tiptap/react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { demoData, type Data, type Id } from './model'
import * as ops from './operations'

interface State extends Data {
  /** Blocco aperto come pagina. */
  currentId: Id | null
  open: (id: Id) => void
  createPage: (title: string) => void
  /** Crea un blocco vuoto collegato alla pagina indicata. */
  createBlockIn: (topicId: Id) => void
  setContent: (id: Id, content: JSONContent) => void
  setTitle: (id: Id, title: string) => void
  setPinned: (id: Id, pinned: boolean) => void
  link: (blockId: Id, topicId: Id) => void
  unlink: (linkId: Id) => void
  setPerspective: (linkId: Id, text: string) => void
  move: (linkId: Id, direction: -1 | 1) => void
  deleteBlock: (id: Id) => void
  resetDemo: () => void
}

const data = (s: State): Data => ({ blocks: s.blocks, links: s.links })

export const useStore = create<State>()(
  persist(
    (set) => ({
      ...demoData(),
      currentId: 'python',
      open: (id) => set({ currentId: id }),
      createPage: (title) =>
        set((s) => {
          const r = ops.createBlock(data(s), { title, pinned: true })
          return { ...r.data, currentId: r.id }
        }),
      createBlockIn: (topicId) =>
        set((s) => {
          const r = ops.createBlock(data(s))
          return ops.link(r.data, r.id, topicId)
        }),
      setContent: (id, content) => set((s) => ops.setContent(data(s), id, content)),
      setTitle: (id, title) => set((s) => ops.setTitle(data(s), id, title)),
      setPinned: (id, pinned) => set((s) => ops.setPinned(data(s), id, pinned)),
      link: (blockId, topicId) => set((s) => ops.link(data(s), blockId, topicId)),
      unlink: (linkId) => set((s) => ops.unlink(data(s), linkId)),
      setPerspective: (linkId, text) => set((s) => ops.setPerspective(data(s), linkId, text)),
      move: (linkId, direction) => set((s) => ops.move(data(s), linkId, direction)),
      deleteBlock: (id) =>
        set((s) => ({
          ...ops.deleteBlock(data(s), id),
          currentId: s.currentId === id ? null : s.currentId,
        })),
      resetDemo: () => set({ ...demoData(), currentId: 'python' }),
    }),
    {
      name: 'multidimensional-notes',
      version: 1,
      partialize: (s) => ({ blocks: s.blocks, links: s.links, currentId: s.currentId }),
    },
  ),
)
